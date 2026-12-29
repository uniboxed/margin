// The way into the Library's Spaces and out of it, and a space made and deleted there, in every theme and on both sides of
// the window, frame by frame in WebKit: the page and the Library's edge move together, one way, from where they were to
// where they end. And at its end, the sidebar on the right: each card whole, none under the window's buttons.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser } from 'playwright';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { holdClock } from './film-spaces.ts';
import { absent } from './engines.ts';
import type { Harness } from './harness.ts';
import { themesInScope } from './package.ts';

declare const T: Harness;
type Frame = { panel: number, page: number };
// (Plasma's Library is its launcher, a panel over a page that stays where it is.)
const OVER = new Set(['plasma']);

test('Spaces\' slides in every theme, on both sides', { skip: absent(webkit), concurrency: 2 }, async (t) => {
  let browser: Browser;
  before(async () => { browser = await webkit.launch({ headless: true }); });
  after(() => browser?.close());
  await Promise.all(themesInScope(PACKAGE_THEMES, (id) => id).flatMap((id) => (['left', 'right'] as const).map((side) => t.test(`${id}, ${side}`, async () => {
    const stage = await Stage.open(browser, id, side === 'left' ? 'dark' : 'light');
    const { page } = stage;
    await stage.mount({ library: { spaces: 3, varied: true }, size: [1440, 860], settings: { sidebarSide: side } });
    await page.evaluate(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); r.setAttribute('m-page-slides', ''); });
    await stage.run('library.open');
    await stage.run('library.section', 'archive');
    await stage.still();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await holdClock(page);
    // The frames of a change, 48 ms apart: the one before it, the one it's drawn in, then those of its slide.
    const film = (change: 'spaces' | 'archive' | 'made' | 'deleted') => page.evaluate(async ([change, right]) => {
      const w = window as any, { mock, host } = w.__rt, step = right ? 24 : -24, box = document.querySelector('.card-edge') ?? document.querySelector('.page')!;
      // (The Library's edge as it's drawn, its cut counted: the outermost point of it at three heights. And the page's.)
      const look = () => {
        const hits = [200, 430, 660].map((y) => {
          const on = (x: number) => !!document.elementFromPoint(x, y)?.closest('.library');
          let x = right ? 0 : innerWidth - 1;
          while (x >= 0 && x < innerWidth && !on(x)) x += step;
          for (let i = 0; i < 12 && on(x - step / 12); i++) x -= step / 12;
          return x;
        });
        const r = box.getBoundingClientRect();
        return { panel: right ? Math.min(...hits) : Math.max(...hits), page: right ? r.right : r.left };
      };
      const out = [look()], { state } = mock;
      if (change === 'spaces' || change === 'archive') T.rtBehavior('library.section', change);
      else {
        mock.state = { ...state, spaces: change === 'made' ? [...state.spaces, { id: 'fresh', name: 'Fresh', color: '#e07aa8', emoji: '' }] : state.spaces.filter((_: unknown, i: number) => i !== 1) };
        host.setState(mock.state);
      }
      out.push(look());
      for (let i = 0; i < 12; i++) { await w.tick(48); out.push(look()); }
      return out as Frame[];
    }, [change, side === 'right'] as const);
    // (Out: a longer panel, its edge farther from the sidebar's side.)
    const wide = side === 'left' ? 1 : -1;
    const check = (what: string, frames: Frame[], way: 1 | -1 | 0) => {
      const say = `${what}: ${frames.map((f) => `${Math.round(f.panel)}/${Math.round(f.page)}`).join(' ')}`;
      const one = (of: (f: Frame) => number, by: number) => frames.every((f, i) => !i || (of(f) - of(frames[i - 1])) * way * wide >= -by);
      if (way) assert.ok(one((f) => f.panel, 4) && one((f) => f.page, 1.5), `one way, ${say}`);
      if (OVER.has(id)) return;
      const gaps = frames.map((f) => f.page - f.panel);
      assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 7, `the page at its edge all along, ${say}`);
      assert.ok(Math.abs(frames[1].panel - frames[0].panel) <= 4 && Math.abs(frames[1].page - frames[0].page) <= 1.5, `from where it was, ${say}`);
    };

    const into = await film('spaces');
    // (Wider than the section it comes from, but where that one is as wide as two panes already.)
    const grows = Math.sign((into.at(-1)!.panel - into[0].panel) * wide) as 1 | -1 | 0;
    check('into Spaces', into, grows);

    const rest = await page.evaluate(() => {
      const box = (e: Element) => { const { left, right, top, bottom, width, height } = e.getBoundingClientRect(); return { left, right, top, bottom, width, height }; };
      const seen = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible' && +getComputedStyle(e).opacity > 0;
      const cards = [...document.querySelectorAll('.lib-spaces .lib-card')];
      // What's drawn of a card's head: the name's own place, hit.
      const free = cards.map((c) => { const r = (c.querySelector('.lc-open') ?? c).getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.lib-card')?.isSameNode(c); });
      const controls = [...document.querySelectorAll('m-window-controls, .window-controls')].filter(seen).map(box).filter((r) => r.width > 0 && r.height > 0);
      // The window's own bar, at its top or its bottom, where a theme keeps one while the Library is open: nothing of the Library over what's pressed there.
      const covered = [...document.querySelectorAll('.margin-sidebar .top :is(button, a), .margin-sidebar .strip :is(button, a), .look-foot .margin-sidebar > .bar :is(button, a)')].filter((e) => seen(e) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= innerWidth)
        .filter((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.library') && !e.closest('.library'); }).map((e) => e.getAttribute('aria-label') ?? e.className);
      return { cards: cards.map(box), free, controls, covered };
    });
    const over = rest.cards.filter((c) => rest.controls.some((r) => r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top));
    assert.deepEqual(over, [], `no card under the window's buttons: ${JSON.stringify(rest.controls)}`);
    assert.ok(rest.cards.every((c) => c.height >= 160 && c.width >= 160 && c.left >= 0 && c.right <= 1440), `each card whole: ${JSON.stringify(rest.cards)}`);
    assert.deepEqual(rest.free, [true, true, true], 'nothing lies over a card\'s name');
    assert.deepEqual(rest.covered, [], 'nothing of the window\'s bar is under the Library');

    check('a space made', await film('made'), 1);
    check('a space deleted', await film('deleted'), -1);
    check('out of Spaces', await film('archive'), -grows as 1 | -1 | 0);
    assert.deepEqual(stage.errors, []);
    await stage.close();
  }))));
});
