// The frames a person notices, by numbers. The whole film is in film-switch.ts and film-rows.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { mountSpaces } from './spaces-fixture.ts';
import { holdClock } from './film-spaces.ts';
import { changes } from './film-rows.ts';
import { icon } from '../ui/fixtures.ts';
import { dragWidth, installRead, readSlide, reverse, spaces, tick } from './switch-read.ts';

const THEMES = themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const)).map(([id]) => id);

/** A few windows at a time, one browser. Report each failure under its theme. */
async function each(read: (browser: Browser, theme: string) => Promise<void>) {
  const browser = await webkit.launch({ headless: true }), left = [...THEMES];
  const results = new Map<string, unknown>();
  try {
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let theme = left.shift(); theme; theme = left.shift()) {
        try { await read(browser, theme); results.set(theme, null); } catch (error) { results.set(theme, error); }
      }
    }));
  } finally { await browser.close(); }
  return results;
}

async function check(page: Page, to: string, click = false) {
  const { pressed, turned, blank, last, landed, leftOver, arrows, space, changes } = await readSlide(page, to, click);
  assert.ok(pressed.slides && pressed.marked === to && (to === 'empty' || pressed.front), `to ${to}: marked from the press, its front row lit: ${JSON.stringify(pressed)}`);
  assert.ok(turned, `to ${to}: the window turns half way`);
  assert.deepEqual(blank, [], 'the old title is still there as the new one starts to appear');
  assert.deepEqual([space, leftOver], [to, false]);
  assert.deepEqual(changes, [], `to ${to}: nothing moves, changes color or changes words at landing`);
  assert.deepEqual([last.scroll, last.more, last.facts], [landed.scroll, landed.more, landed.facts]);
  if (landed.facts) assert.deepEqual(landed.facts.slice(1), ['work', 'empty'].includes(to) ? ['Pinned: 0', 'Folders: 0'] : ['Pinned: 3', 'Folders: 2']);
  assert.ok(arrows.every((a) => a < .5), `a scroll arrow fades in: ${arrows.join()}`);
}

async function switches(browser: Browser, theme: string) {
  const narrow = ['platinum', 'metro'].includes(theme);
  const page = await browser.newPage({ viewport: { width: 1280, height: narrow ? 560 : 800 }, colorScheme: 'light', reducedMotion: 'no-preference' });
  try {
    const errors = await mountSpaces(page, { spaces: spaces(theme), crowded: true, dark: false, settings: { pageToolbar: false, ...(narrow ? { sharedSidebarWidth: 200 } : {}) } });
    await page.waitForFunction((theme) => { const s = (window as any).marginApp.stats(); return s.themeDrawn === theme && !s.swapsPending; }, theme);
    await page.evaluate(() => document.fonts.ready.then(() => 0));
    await holdClock(page);
    await tick(page, 100, 5);
    await installRead(page);
    assert.deepEqual(await reverse(page), ['work', true, 'home', 'home', false], 'past half way, then back with the fingers');
    if (theme === 'arcadia' || theme === 'dots') {
      // The old list's lower edge used to stay over the player until landing.
      await page.evaluate((art) => (window as any).send('media', { sources: [{ id: 'tab:103', source: 'tab', tabId: 103, title: 'Background Song', subtitle: 'The Band', artwork: art, playing: true, muted: false, canPrev: true, canNext: true, updatedAt: Date.now(), pausedAt: null }] }), icon([200, 90, 60]));
      await tick(page, 100, 4);
      assert.ok(await page.locator('.mini-player').count());
    }
    await check(page, 'work');
    if (['aero', 'aqua', 'dos', 'gray', 'macintosh'].includes(theme)) {
      await check(page, 'empty');
      await check(page, 'home');
    }
    const widths = await dragWidth(page);
    assert.ok(widths.slice(1, -1).every((r, i) => r.width > widths[i].width), JSON.stringify(widths));
    const live = widths.at(-2)!, end = widths.at(-1)!;
    assert.ok(Math.abs(live.width - end.width) <= 5 && Math.abs(live.row - end.row) <= 2, JSON.stringify(widths));

    // The other way people switch: out over the page, on a background, with one space that has no icon.
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => {
      const w = window as any, send = w.send;
      w.send = (type: string, m: any) => send(type, type === 'state' ? { state: { ...m.state, settings: { ...m.state.settings, sidebarPinnedOpen: false } } } : m);
      w.send('systemAppearance', { dark: true });
      w.app.show('own');
    });
    await page.mouse.move(500, 450);
    await tick(page, 100, 5);
    await page.mouse.move(1, 450);
    await tick(page, 100, 6);
    assert.equal(await page.locator('[data-sidebar]').first().getAttribute('data-sidebar'), 'peek');
    await check(page, 'new', true);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

for (const [name, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test(`a switch by key, click and two fingers, docked and out over the page in every theme, in ${name}`, { skip: absent(engine) }, async (t) => {
    for (const [theme, error] of await each(switches)) await t.test(theme, () => { if (error) throw error; });
  });
  test(`the list's own changes, in every theme: the rows, their frames and the player move together, in ${name}`, { skip: absent(engine) }, async (t) => {
    const seen = await each(async (browser, theme) => {
      const { snaps } = await changes(browser, theme);
      assert.deepEqual(snaps.map((s) => `${s.change}: ${s.what}`), []);
    });
    for (const [theme, error] of seen) await t.test(theme, () => { if (error) throw error; });
  });
}
