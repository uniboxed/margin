// The next/previous-tab keys as Margin.app hands them on, in its own page (host/overlay.ts, ui/behaviors/tab-keys.ts):
// the highlight moves at each press through everything the sidebar shows, what isn't open yet is opened once a run rests
// on it, and anything else in between ends the run. The order itself: tests/switching-pick.test.ts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import type { Browser, Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { asked, hold, key, lit, mountKeys, type KeysOptions } from './tab-keys-fixture.ts';
import { eventually, elapse, until } from '../support/wait.ts';
import { frames } from '../support/frames.ts';
import { decodePng } from './page-card.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';

const LINE = ['f0', 'f1', 'f2', 'f3', 'a', 'b', 'c', 'd', 'e', 'f', 'p1', 'p2', 't-12', 't-11', 't-10'];
// A press on its own, not in a run with the one before (tab-keys.ts RUN_MS, REST_MS).
const apart = () => elapse(340, 'the next press is one of its own, not a run\'s');
const rested = () => elapse(400, 'a run that opened something more would have by now');
const light = (c: number[]) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: number[], b: number[]) => { const [l, m] = [light(a), light(b)]; return (Math.max(l, m) + 0.05) / (Math.min(l, m) + 0.05); };
// Looks that draw favorites, folders or the list their own way: tiles, a grid under a tab, a launcher's list, cards.
const LOOKS = ['liquid-glass', 'metro', 'raycast', 'plasma', 'aqua', 'dos', 'linear'];

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  let browser: Browser;
  before(async () => { if (!absent(engine)) browser = await engine.launch({ headless: true }); });
  after(async () => { await browser?.close(); });
  const keysTest = (what: string, options: KeysOptions, run: (page: Page) => Promise<void>, viewport = { width: 1280, height: 800 }) =>
    test(`${what}, in ${name}`, { skip: absent(engine) }, async () => {
      const page = await browser.newPage({ viewport });
      try {
        const errors = await mountKeys(page, options);
        await run(page);
        assert.deepEqual(errors, []);
      } finally { await page.close(); }
    });
  const drawn = async (page: Page, rows: string[], what?: string) => { await frames(page, 3); assert.deepEqual(await lit(page), rows, what); };

  keysTest('private windows between pins and tabs open with their own action in both directions', { front: 't-12' }, async (page) => {
    await page.evaluate(() => {
      const w = window as any, { state, say } = w.core, answer = w.answer;
      state.private = [1, 2].map((n) => ({ id: 'private-' + n, spaceId: 'home', browser: 'Chrome', name: 'Private Window', active: false, private: true }));
      w.answer = async (request: any) => {
        if (request.type === 'private.show') {
          const id = request.payload.id;
          w.core.asked.push('private.show:' + id);
          for (const tab of Object.values(state.openTabs.tabs) as any[]) tab.active = false;
          for (const row of state.private) row.active = row.id === id;
          say();
          return {};
        }
        if (request.type === 'activateTab') for (const row of state.private) row.active = false;
        return answer(request);
      };
      say();
    });
    await frames(page, 3);
    for (const [way, id] of [['prev-tab', 2], ['prev-tab', 1], ['next-tab', 2]] as const) {
      await key(page, way);
      await frames(page, 3);
      assert.equal((await asked(page)).at(-1), 'private.show:private-' + id);
      assert.equal(await page.locator('[data-private-id="private-' + id + '"].active').count(), 1);
    }
    await key(page, 'next-tab');
    await drawn(page, ['t-12']);
    assert.equal((await asked(page)).at(-1), 'activateTab:12');
  });

  keysTest('one press on a sleeping pin: lit at once, opened at once as its click opens it', { front: 'f3', open: ['f3'], lag: 500 }, async (page) => {
    await key(page, 'next-tab');
    await drawn(page, ['a'], 'before the core has answered');
    assert.deepEqual(await asked(page), ['openPin:a']);
    await until(() => page.evaluate(() => (window as any).core.front() === 't-900'), { what: 'its page in front' });
    await drawn(page, ['a']);
    await rested();
    assert.deepEqual(await asked(page), ['openPin:a'], 'once');
  });

  keysTest('down the whole sidebar and round, a closed folder\'s tabs under it; up is the same way back', { open: ['f1', 'c'] }, async (page) => {
    for (const way of ['next-tab', 'prev-tab'] as const) {
      const line = way === 'next-tab' ? LINE : [...LINE].reverse();
      const seen: string[] = [];
      // (From t-10, the last row; up from the last again: the walk's first press is the wrap.)
      for (const row of way === 'next-tab' ? line : [...line.slice(1), line[0]]) {
        await key(page, way);
        await frames(page, 3);
        const now = await lit(page);
        assert.equal(now.length, 1, `one row lit at ${row}: ${now}`);
        seen.push(now[0]);
        await apart();
      }
      assert.deepEqual(seen, way === 'next-tab' ? line : [...line.slice(1), line[0]]);
    }
    assert.equal(await page.locator('[data-folder-id="projects"].open').count(), 0, 'the folder stayed closed');
  });

  keysTest('a key held over ten sleeping rows: the highlight goes past each, only the last is opened', {}, async (page) => {
    // Up from t-10: t-11 by the press, t-12, then nothing open: p2, p1, f, e, d, c, b, a, f3, f2.
    await hold(page, 'prev-tab', 11);
    await eventually(async () => assert.deepEqual(await lit(page), ['f2']));
    assert.deepEqual((await asked(page)).filter((a) => a.startsWith('open')), [], 'nothing opened on the way');
    await eventually(async () => assert.equal((await asked(page)).at(-1), 'openFavorite:f2'));
    await rested();
    assert.deepEqual((await asked(page)).filter((a) => a.startsWith('open')), ['openFavorite:f2'], 'only the one it stopped at');
    await drawn(page, ['f2']);
  });

  keysTest('letting go stops where the highlight is', { favorites: 2 }, async (page) => {
    await hold(page, 'prev-tab', 5);
    await frames(page, 3);
    const at = await lit(page);
    assert.equal(at.length, 1);
    await rested();
    await drawn(page, at);
    assert.equal((await asked(page)).at(-1), `openPin:${at[0]}`);
  });

  keysTest('a run through pages that are open switches to each, and never opens one it goes past again', { open: ['f0', 'f1', 'f2', 'f3', 'a'], lag: 60 }, async (page) => {
    await hold(page, 'next-tab', 6, 60);
    await eventually(async () => assert.deepEqual(await lit(page), ['c']));
    await rested();
    const all = await asked(page);
    assert.ok(all.every((a) => !['openPin:b', 'openPin:d'].includes(a)), String(all));
    assert.equal(all.at(-1), 'openPin:c');
    await drawn(page, ['c']);
  });

  keysTest('back over a page still on its way: the highlight stays where the keys are', { lag: 250 }, async (page) => {
    // Down to f0, opened at once, and back to t-10 before its page is in front.
    await key(page, 'next-tab');
    await frames(page, 2);
    await key(page, 'prev-tab');
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) { await frames(page, 2); for (const row of await lit(page)) seen.add(row); }
    await rested();
    assert.deepEqual([...seen], ['t-10']);
    assert.equal(await page.evaluate(() => (window as any).core.front()), 't-10');
  });

  keysTest('favorites, one open: switched to or opened as a click does', { open: ['f1'] }, async (page) => {
    await key(page, 'next-tab');
    await drawn(page, ['f0']);
    await apart();
    await key(page, 'next-tab');
    await drawn(page, ['f1']);
    await apart();
    assert.deepEqual(await asked(page), ['openFavorite:f0', 'openFavorite:f1']);
  });

  keysTest('a split of a pin\'s page and a tab: one row in the list, the pin a stop of its own', { open: ['a'], split: ['a', 't-11'] }, async (page) => {
    // The list: t-12, the split (t-11's place), t-10.
    await key(page, 'prev-tab');
    await drawn(page, ['a', 'both'], 'the split, its pinned pane used last lit with it');
    await apart();
    await key(page, 'prev-tab');
    await drawn(page, ['t-12']);
    await apart();
    await key(page, 'next-tab');
    await apart();
    await key(page, 'next-tab');
    await drawn(page, ['t-10'], 'one stop on the way back too');
  });

  keysTest('a click in the middle of a run: the run is over, only what was clicked is shown', { favorites: 2 }, async (page) => {
    await key(page, 'prev-tab');
    await hold(page, 'prev-tab', 2);
    await eventually(async () => assert.deepEqual(await lit(page), ['p1']));
    await page.locator('[data-tab-id="10"]').click();
    await rested();
    assert.ok(!(await asked(page)).some((a) => a.startsWith('openPin')), String(await asked(page)));
    await drawn(page, ['t-10']);
    await key(page, 'prev-tab');
    await drawn(page, ['t-11'], 'the next press goes from what was clicked');
  });

  for (const [what, act] of [
    ['a space switch', (page: Page) => page.evaluate(() => (window as any).send('command', { name: 'next-space' }))],
    ['the page in front closed (⌘W)', (page: Page) => page.evaluate(() => (window as any).core.close(12))],
    ['a press on the page', (page: Page) => page.evaluate(() => (window as any).send('pressOutside'))],
    ['the command bar', (page: Page) => page.evaluate(() => (window as any).send('command', { name: 'palette' }))],
  ] as const) {
    keysTest(`${what} in the middle of a run: what was waiting is dropped`, {}, async (page) => {
      await hold(page, 'prev-tab', 4); // t-11, t-12, then p2, p1, f
      await eventually(async () => assert.deepEqual(await lit(page), ['f']));
      await act(page);
      await rested();
      assert.ok(!(await asked(page)).some((a) => a.startsWith('openPin')), String(await asked(page)));
      assert.ok(!(await lit(page)).includes('f'), 'its highlight is gone too');
    });
  }

  for (const [way, row] of [['next-tab', 'f0'], ['prev-tab', 't-10']] as const) {
    keysTest(`${way} from New Tab or a page with no row: the ${row === 'f0' ? 'first' : 'last'} one`, { front: 'none' }, async (page) => {
      await key(page, way);
      await drawn(page, [row]);
    });
  }

  keysTest('the row landed on comes into sight, in the list and in a folder; the list doesn\'t move for one in sight', { loose: 24, tabs: 24 }, async (page) => {
    const inSight = (sel: string) => page.locator(sel).evaluate((el) => {
      const list = el.closest('.tabs-section')!.getBoundingClientRect(), r = el.getBoundingClientRect();
      return r.top >= list.top - 1 && r.bottom <= list.bottom + 1;
    });
    const top = () => page.locator('.tabs-section').evaluate((el) => el.scrollTop);
    await hold(page, 'prev-tab', 30, 25);
    await rested();
    const [at] = await lit(page);
    await eventually(async () => assert.equal(await inSight(`:is([data-pin-id="${at}"], [data-tab-id="${at.slice(2)}"])`), true, at));
    const was = await top();
    assert.ok(was > 0, `scrolled: ${was}`);
    await key(page, 'prev-tab');
    await rested();
    await key(page, 'next-tab');
    await rested();
    assert.ok(Math.abs(await top() - was) < 80, 'only as far as it takes');
  }, { width: 1280, height: 620 });

  // (Blocks: tiles in a grid that scrolls by itself, from its top; Ubuntu: a dock that does, from its end, where its spaces are.)
  for (const theme of ['blocks', 'ubuntu']) {
    keysTest(`${theme}: favorites that scroll come into sight too, the last and the first`, { theme, favorites: 28, lag: 60_000 }, async (page) => {
      const cut = (id: string) => page.locator(`[data-favorite-id="${id}"]`).evaluate((el) => {
        const r = el.getBoundingClientRect();
        let cut = 0;
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (getComputedStyle(p).overflowY === 'visible') continue;
          const c = p.getBoundingClientRect();
          cut = Math.max(cut, c.top - r.top, r.bottom - c.bottom);
        }
        return cut;
      });
      assert.ok(Math.max(await cut('f0'), await cut('f27')) > 1, 'they don\'t all fit');
      await hold(page, 'next-tab', 27, 25);
      await drawn(page, ['f27']);
      await eventually(async () => assert.ok(await cut('f27') <= 1, `the last: ${await cut('f27')}`));
      await hold(page, 'prev-tab', 26, 25);
      await drawn(page, ['f0']);
      await eventually(async () => assert.ok(await cut('f0') <= 1, `the first: ${await cut('f0')}`));
    }, { width: 1280, height: 620 });
  }

  for (const theme of ['arcadia', ...LOOKS]) {
    keysTest(`${theme}: the highlight on a favorite, a pin, a closed folder's tab and a tab, at once`, { theme, lag: 300 }, async (page) => {
      for (const [press, row] of [['next-tab', 'f0'], ['prev-tab', 't-10'], ['prev-tab', 't-11']] as const) { await key(page, press); await frames(page, 3); assert.deepEqual(await lit(page), [row]); await apart(); }
      await key(page, 'prev-tab');
      await hold(page, 'prev-tab', 1);
      await eventually(async () => assert.deepEqual(await lit(page), ['p1']));
      await key(page, 'prev-tab', true);
      await drawn(page, ['f'], 'under its closed folder');
    });
  }
  // (`active` alone says nothing of what's drawn. In dark, Arcadia's, 8-Bit's and shadcn's lit favorite was the plain one but
  // for a shade nobody sees, 8-Bit's cursor drawn round an open one only: while the keys were on favorites nothing moved, 2026-12-29.
  // Nine favorites: from seven on, themes that list them by name have them as tiles, Linear's lit one no different either.)
  for (const theme of PACKAGE_THEMES) {
    keysTest(`${theme}, in dark: the highlight can be seen, on a favorite and a pin that aren't open`, { theme, settings: { appearance: 'dark' }, favorites: 9, front: 'a', open: ['a', 'f1'], lag: 60_000 }, async (page) => {
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      const next = async (id: string, sel: string) => {
        const box = (await page.locator(`.margin-sidebar ${sel}`).first().boundingBox())!;
        // (With what's round it: Metro's is a frame round the tile.)
        const clip = { x: Math.max(0, Math.floor(box.x) - 3), y: Math.floor(box.y) - 3, width: Math.ceil(box.width) + 6, height: Math.ceil(box.height) + 6 };
        const shot = async () => decodePng(await page.screenshot({ clip }));
        const plain = await shot();
        await key(page, 'next-tab');
        await drawn(page, [id]);
        await eventually(async () => {
          const now = await shot();
          let seen = 0;
          for (let y = 0; y < clip.height; y++) for (let x = 0; x < clip.width; x++) if (contrast(plain(x, y), now(x, y)) >= 1.2) seen++;
          const share = 100 * seen / (clip.width * clip.height);
          assert.ok(share >= 2, `${id}: ${share.toFixed(1)} % of it looks any different`);
        });
      };
      await next('b', '[data-pin-id="b"]');
      await page.locator('.margin-sidebar [data-favorite-id="f1"]').click();
      await drawn(page, ['f1']);
      await page.mouse.move(700, 500);
      await next('f2', '[data-favorite-id="f2"]');
    });
  }
  assert.ok(LOOKS.every((id) => PACKAGE_THEMES.includes(id as typeof PACKAGE_THEMES[number])));
}
