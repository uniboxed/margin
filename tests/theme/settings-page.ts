// Settings as its own page, for each built-in theme's own file (Margin.app's Settings tab, margin://settings; the
// new-tab page's #settings), decided by Tirth (2026-11-20): as macOS's System Settings, its categories in a sidebar
// (Appearance, Tabs, Browsing, Keyboard) and the chosen one's settings beside it, with no start-page sections; a
// category clicked shows its own fields; in Margin.app's own window, Settings is never under the launcher's search
// field (its own tab there). In a real engine, the theme's own buttons clicked.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import type { Harness } from './harness.ts';

declare const T: Harness;

// (`shortcuts`: the core's defaults for the Mac, as its hello says them: tests/fixtures/shortcut-defaults.json.)
export const MAC_KEYS = JSON.parse(readFileSync(new URL('../fixtures/shortcut-defaults.json', import.meta.url), 'utf8')).mac;
const PLATFORM = { browser: 'safari', os: 'mac', features: { nestedTabs: true, sleepTabs: 'close', blockGestures: true, newTabHint: true, search: 'app', shortcuts: MAC_KEYS } };

export async function settingsPageChecks(page: Page) {
  const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
  const count = (s: string) => ev((x) => T.rtCount(x), s);
  const text = (s: string) => ev((x) => T.rtText(x), s);

  // Margin.app's own window, its launcher: no Settings under the search field.
  await ev((p) => T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: 'fullscreen', appWindow: true, platform: { ...p, features: { ...p.features, haptics: true } } }), PLATFORM);
  assert.ok(await count('.launcher') === 1, 'the launcher drawn');
  assert.equal(await count('.launcher [aria-expanded]'), 0, 'no Settings button in the launcher (its own tab)');
  assert.equal(await count('.settings-form, .settings-page'), 0);

  // Its Settings tab: the page.
  await ev(() => T.rtSetUi({ settingsPage: true }));
  assert.equal(await count('.launcher'), 0, 'no launcher behind it');
  assert.equal(await count('.launcher-query, .tile, .archive-row'), 0, 'no start-page sections');
  assert.deepEqual(await text('.settings-title'), ['Settings']);
  assert.deepEqual(await text('.settings-category .category-label'), ['Appearance', 'Tabs', 'Browsing', 'Keyboard']);
  assert.equal(await count('.settings-category .category-icon svg'), 4, 'each with its icon');
  assert.deepEqual(await text('.settings-category.selected .category-label'), ['Appearance'], 'the first chosen');
  assert.deepEqual(await text('.pane-title'), ['Appearance']);
  assert.equal(await count('.settings-form select'), 6);
  const position = page.locator('label.setting').filter({ hasText: 'Tab position' }).locator('select');
  assert.equal(await position.inputValue(), 'sidebar');
  await position.selectOption('top');
  assert.deepEqual(await ev(() => T.rtSent().filter(([name]) => name === 'updateSettings').at(-1)?.[1].patch), { tabPosition: 'top' });
  const swipe = page.locator('label.setting').filter({ hasText: 'Swipe Feedback' }).locator('select');
  assert.equal(await swipe.inputValue(), 'subtle');
  await swipe.selectOption('enhanced');
  assert.deepEqual(await ev(() => T.rtSent().filter(([name]) => name === 'updateSettings').at(-1)?.[1].patch), { swipeFeedback: 'enhanced' });
  assert.equal(await count('.settings-form input.shortcut'), 0);

  // A category clicked: its own fields.
  await page.click('.settings-category[data-category="keyboard"]');
  assert.deepEqual(await text('.pane-title'), ['Keyboard']);
  assert.deepEqual(await text('.settings-category.selected .category-label'), ['Keyboard']);
  assert.equal(await count('.settings-form input.shortcut'), 15, 'the five, and Margin.app\'s ten (the split\'s two: docs/FLEX-SPLIT.md step 4)');
  assert.deepEqual(await text('.settings-form .setting-group'), ['Margin.app'], 'Margin.app\'s under their own heading');
  assert.equal(await count('.settings-form select'), 0);
  await page.click('.settings-category[data-category="tabs"]');
  assert.equal(await count('.settings-form input.number'), 2, 'archive and sleep');
  assert.equal(await count('.settings-form textarea'), 1, 'never-sleep sites');
  const web = page.locator('label.setting').filter({ hasText: 'Nest tabs opened by websites' }).locator('input');
  const apps = page.locator('label.setting').filter({ hasText: 'Nest tabs opened from apps' }).locator('input');
  assert.ok(await web.isChecked() && await apps.isChecked());
  await web.click();
  assert.ok(!await web.isChecked() && await apps.isChecked());
  await page.click('.settings-category[data-category="browsing"]');
  assert.ok(await count('.settings-form input.toggle') >= 4, 'gestures, the frame, the hint');
  // The page's parts sit side by side: the categories left of the settings, both inside the page card.
  const boxes = await ev(() => {
    const box = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
    return { nav: box('.settings-nav'), pane: box('.settings-pane'), page: box('.settings-page') };
  });
  assert.ok(boxes.nav[2] <= boxes.pane[0] + 1, `the categories beside the settings: ${boxes.nav} ${boxes.pane}`);
  assert.ok(boxes.nav[0] >= boxes.page[0] - 1 && boxes.pane[2] <= boxes.page[2] + 1, 'inside the page card');
  assert.deepEqual(await ev(() => T.rtRefused()), []);
  await ev(() => T.unmountRuntime());

  // A real session uses numeric live tab ids and stable item ids for parentage.
  await ev((platform) => T.mountRuntime({
    container: 'document', width: 1280, height: 800, mode: 'fullscreen', hosted: true, closed: false, platform,
    prepare(mock) {
      const [root, child, leaf] = mock.space.today.map((t) => mock.state.tabs[Number(t.id)]);
      Object.assign(root, { mid: 't-root' });
      Object.assign(child, { mid: 't-child', openerId: 't-root' });
      Object.assign(leaf, { openerId: 't-child' });
    },
  }), PLATFORM);
  const rows = await ev(() => Array.from(document.querySelectorAll('a.tab:not(.pin)')).slice(0, 4).map((row) => ({
    nested: row.classList.contains('child-tab'), indent: parseFloat(getComputedStyle(row).marginInlineStart),
  })));
  assert.deepEqual(rows.map((r) => r.nested), [false, true, true, false]);
  assert.ok(rows[1].indent > rows[0].indent && rows[2].indent > rows[1].indent, JSON.stringify(rows));
  assert.deepEqual(await ev(() => T.rtRefused()), []);
  await ev(() => T.unmountRuntime());

  // Over a browser (the new-tab page's #settings): the same page; its launcher still has Settings under the field.
  await ev((p) => T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: 'inpage', inNewTab: true, platform: p }), PLATFORM);
  assert.equal(await count('.launcher [aria-expanded]'), 1, 'the launcher\'s Settings button');
  await ev(() => T.rtSetUi({ settingsPage: true }));
  assert.equal(await count('.settings-category'), 4);
  assert.equal(await swipe.count(), 0, 'no haptics setting in the browser overlay');
  await ev(() => T.unmountRuntime());
}
