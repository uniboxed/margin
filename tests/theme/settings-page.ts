// Settings as its own page, for each built-in theme's own file (Margin.app's Settings tab, margin://settings; the
// new-tab page's #settings), decided 2026-11-20: as macOS's System Settings, its categories in a sidebar
// (Appearance, Tabs, Browsers, Keyboard, …) and the chosen one's settings beside it, with no start-page sections; a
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
  assert.deepEqual(await text('.settings-category .category-label'), ['Appearance', 'Tabs', 'Browsers', 'Keyboard']);
  assert.equal(await count('.settings-category .category-icon svg'), 4, 'each with its icon');
  assert.deepEqual(await text('.settings-category.selected .category-label'), ['Appearance'], 'the first chosen');
  assert.deepEqual(await text('.pane-title'), ['Appearance']);
  assert.equal(await count('.settings-form select'), 5, 'the theme, the sidebar\'s side, the two ticks, and this theme\'s own side');
  const groups = await text('.settings-form .group-label');
  assert.equal(groups[0], 'Motion and feel', 'the first card is the page\'s own, with no heading');
  assert.match(groups[1], /^Settings of “/);
  const swipe = page.locator('label.setting').filter({ hasText: 'Tick when switching spaces' }).locator('select');
  assert.equal(await swipe.inputValue(), 'subtle');
  await swipe.selectOption('enhanced');
  assert.deepEqual(await ev(() => T.rtSent().filter(([name]) => name === 'updateSettings').at(-1)?.[1].patch), { swipeFeedback: 'enhanced' });
  assert.equal(await count('.settings-form input.shortcut'), 0);

  // A category clicked: its own fields.
  await page.click('.settings-category[data-category="keyboard"]');
  assert.deepEqual(await text('.pane-title'), ['Keyboard']);
  assert.deepEqual(await text('.settings-category.selected .category-label'), ['Keyboard']);
  assert.equal(await count('.settings-form input.shortcut'), 17, 'five shared and twelve in the app, Show or hide the toolbar among them');
  assert.deepEqual(await text('.settings-form .group-label'), ['Tabs, spaces, split views and more'], 'Margin.app\'s under their own heading');
  assert.equal(await count('.settings-form select'), 0);
  await page.click('.settings-category[data-category="tabs"]');
  assert.equal(await count('.settings-form select'), 2, 'when tabs are archived, and whose the favorites are');
  assert.equal(await count('.settings-form input.number'), 0);
  assert.equal(await count('.settings-form textarea'), 1, 'the sites never unloaded: Chrome\'s pages are, to save memory');
  const web = page.locator('label.setting').filter({ hasText: 'Nest tabs opened by websites' }).locator('input');
  const apps = page.locator('label.setting').filter({ hasText: 'Nest tabs opened from apps' }).locator('input');
  assert.ok(await web.isChecked() && await apps.isChecked());
  await web.click();
  assert.ok(!await web.isChecked() && await apps.isChecked());
  await page.click('.settings-category[data-category="browsing"]');
  assert.ok(await count('.settings-form input.toggle') >= 4, 'gestures, the frame, the hint');

  await settingsSearchChecks(page);
  await recorderChecks(page);

  // The page's parts sit side by side: the categories left of the settings, both inside the page card.
  const boxes = await ev(() => {
    const box = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
    return { nav: box('.settings-nav'), pane: box('.settings-pane'), page: box('.settings-page') };
  });
  assert.ok(boxes.nav[2] <= boxes.pane[0] + 1, `the categories beside the settings: ${boxes.nav} ${boxes.pane}`);
  assert.ok(boxes.nav[0] >= boxes.page[0] - 1 && boxes.pane[2] <= boxes.page[2] + 1, 'inside the page card');
  assert.deepEqual(await ev(() => T.rtRefused()), []);
  await ev(() => T.unmountRuntime());

  // Settings › Brief (Margin.app's own window on the Mac, docs/BRIEF.md §5): its category, with the theme's icon; each
  // tier's choice; a chosen one's model, Test and key buttons, drawn with the theme's own inputs.
  const brief = { ...PLATFORM, features: { ...PLATFORM.features, briefAi: {
    loaded: true, providers: true, onDevice: true, keys: { anthropic: false },
    backends: [{ id: 'codex', label: 'Codex', key: false, needsModel: false, small: '', large: '' }, { id: 'anthropic', label: 'Anthropic API', key: true, needsModel: false, small: 'claude-haiku-5-5', large: 'claude-opus-5-5' }],
    settings: { small: { backend: 'anthropic', model: '', port: null }, large: null },
  } } };
  await ev((p) => T.mountRuntime({ container: 'document', width: 1280, height: 800, mode: 'fullscreen', appWindow: true, platform: p,
    prepare(mock) {
      const tab = Object.values(mock.state.tabs).find((t) => mock.state.tabSpace[t.id] === mock.space.id && !t.active)!;
      mock.state = { ...mock.state, tabs: { ...mock.state.tabs, [tab.id]: { ...tab, mid: 't-source' } } };
    },
  }), brief);
  await ev(() => T.rtSetUi({ settingsPage: true }));
  assert.deepEqual(await text('.settings-category .category-label'), ['Appearance', 'Tabs', 'Browsers', 'Keyboard', 'AI Beta']);
  assert.equal(await count('.settings-category .category-icon svg'), 5, 'Brief with its icon too');
  await page.click('.settings-category[data-category="brief"]');
  assert.deepEqual(await text('.pane-title'), ['AI Beta']);
  assert.match((await text('.pane-help'))[0], /^This part is new and can get things wrong\./);
  assert.equal(await count('.settings-form select'), 2, 'quick work, and writing the Brief');
  assert.deepEqual(await text('.settings-form .group-label'), ['Features', 'Ask Smart Intelligence', 'Local Brief', 'AI', 'Keys']);
  // Its switches, all on to begin with: the whole of it, then each part (docs/BRIEF.md §7).
  assert.equal(await count('.settings-form input.toggle'), 6, 'the whole of it, Ask, Local Brief, Morning updates, App activity, Calendar');
  assert.equal(await count('.settings-form input.toggle:checked'), 6, 'all on');
  await page.locator('.settings-form button').filter({ hasText: 'Create a Brief' }).click();
  assert.equal(await ev(() => T.rtPerformed().at(-1)), 'brief.digest');
  const sourceId = 'b-' + 'a'.repeat(64);
  const space = await ev((id) => {
    const space = T.rtVm().space;
    T.rtSetUi({ briefPreview: { space, request: 42, digest: true, mode: 'single',
      groups: [{ topic: 'Recent pages', tabs: [{ id, title: 'Book club', activity: { at: 1790000000000, visits: 3, kept: false } }] }] } });
    return space;
  }, sourceId);
  assert.match((await text('.settings-form')).join(' '), /You visited “Book club” 3 times/);
  await page.locator('.settings-form button').filter({ hasText: 'Book club' }).click();
  assert.deepEqual(await ev(() => T.rtPerformedFull().at(-1)), ['brief.source', { space, request: 42, source: sourceId }]);
  const source = await ev(() => {
    T.rtSetUi({ briefPreview: { space: T.rtVm().space, request: 1, mode: 'single',
      groups: [{ topic: 'Recent tabs', tabs: [{ id: 't-source', title: 'Orchard harvest' }] }] } });
    T.rtSentClear();
    return Object.values(T.rtState().tabs).find((t) => t.mid === 't-source')!.id;
  });
  await page.locator('.settings-form button').filter({ hasText: 'Orchard harvest' }).click();
  assert.ok(await ev((id) => T.rtSent().some(([name, arg]) => name === 'activateTab' && arg.tabId === id), source), 'opens the cited tab');
  await page.click('.settings-category[data-category="tabs"]');
  await page.click('.settings-category[data-category="brief"]');
  assert.ok(!(await text('.settings-form button')).includes('Orchard harvest'), 'leaving Brief clears the preview');
  await page.locator('.settings-form button').filter({ hasText: 'Open Brief' }).click();
  assert.equal(await ev(() => T.rtPerformed().at(-1)), 'brief.open');
  await ev(() => T.rtSetUi({ settingsPage: false, briefPage: true }));
  assert.deepEqual(await text('.brief-page h1'), ['Brief']);
  assert.equal(await count('.brief-page select, .settings-nav'), 0);
  assert.equal(await ev(() => T.rtPerformed().at(-1)), 'brief.page');
  await page.locator('.brief-page button').filter({ hasText: 'Include app activity' }).click();
  assert.equal(await ev(() => T.rtPerformed().at(-1)), 'brief.activity');
  await page.locator('.brief-page button').filter({ hasText: 'Remember for 7 days' }).click();
  assert.equal(await ev(() => T.rtPerformedFull().at(-1)?.[1]?.action), 'remember');
  await page.locator('.brief-page button').filter({ hasText: 'Show calendar' }).click();
  assert.equal(await ev(() => T.rtPerformed().at(-1)), 'brief.calendar');
  await page.locator('.brief-page button').filter({ hasText: 'Enable morning updates' }).click();
  assert.equal(await ev(() => T.rtPerformed().at(-1)), 'brief.morning');
  assert.deepEqual(await ev(() => T.rtRefused()), []);
  await ev(() => T.unmountRuntime());

  // The active hosted row opens Ask in this page. No request for text is made by opening it.
  await ev((p) => T.mountRuntime({
    container: 'document', width: 1280, height: 800, mode: 'fullscreen', hosted: true, appWindow: true, closed: false,
    platform: { ...p, features: { ...p.features, ask: true } },
    prepare(mock) { mock.activate(Number(mock.space.today[0].id)); },
  }), brief);
  await page.locator('a.tab:not(.pin)').first().click({ button: 'right' });
  await page.getByText('Ask', { exact: true }).click();
  await page.locator('margin-ask').waitFor({ state: 'attached' });
  assert.ok(!(await ev(() => T.rtPerformedFull())).some(([name]) => name === 'intelligence.open'));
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

/** The Settings page's search: every setting with the words, under where it is; ✕ or a category clicked ends it. */
async function settingsSearchChecks(page: Page) {
  const texts = (s: string) => page.evaluate((x) => T.rtText(x), s);
  const field = page.locator('input.settings-search, .settings-search input');
  assert.equal(await field.count(), 1, 'a search field over the categories');
  await field.click();
  await page.keyboard.type('sidebar');
  assert.ok(await field.evaluate((el) => el === (el.getRootNode() as Document).activeElement), 'typing stays in the field while the page changes');
  // (The theme's own settings are under its name: a sidebar's width, where it has one.)
  assert.deepEqual((await texts('.settings-form .group-label')).filter((x) => !x.includes('Settings of “')), ['Appearance', 'Keyboard']);
  assert.ok((await texts('.settings-form .label')).includes('Sidebar position'));
  assert.equal(await page.locator('.settings-category.selected').count(), 0, 'no one category while looking in all');
  await field.fill('no such setting');
  assert.equal(await page.locator('.settings-form .setting:not(.info)').count(), 0);
  assert.match((await texts('.settings-pane')).join(' '), /No settings match/);
  await field.fill('reload');
  await page.click('.settings-category[data-category="browsing"]');
  assert.equal(await field.inputValue(), '', 'a category clicked ends the search');
  assert.deepEqual(await texts('.pane-title'), ['Browsers']);
}

/** The shortcut recorder: Return starts it, Tab leaves it and goes on, Esc cancels; the app's own keys rest meanwhile. */
async function recorderChecks(page: Page) {
  await page.click('.settings-category[data-category="keyboard"]');
  const next = page.locator('label.setting').filter({ hasText: 'Next tab' }).locator('input');
  const prev = page.locator('label.setting').filter({ hasText: 'Previous tab' }).locator('input');
  const recording = (l: typeof next) => l.evaluate((el) => el.classList.contains('recording'));
  const active = (l: typeof next) => l.evaluate((el) => el === (el.getRootNode() as Document).activeElement);
  const before = await page.evaluate(() => T.rtPerformed().length);
  const kept = await next.inputValue();
  await next.focus();
  assert.equal(await recording(next), false, 'reached with Tab: nothing begins by itself');
  await page.keyboard.press('Enter');
  assert.ok(await recording(next) && await active(next));
  assert.notEqual(await next.inputValue(), kept, 'it asks for the keys');
  await page.keyboard.press('Escape');
  assert.ok(!await recording(next) && await active(next), 'Esc cancels and stays on the field');
  assert.equal(await next.inputValue(), kept);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.ok(!await recording(next) && await active(prev), 'Tab goes on to the next one');
  assert.deepEqual((await page.evaluate(() => T.rtPerformedFull())).slice(before), [true, false, true, false].map((on) => ['keys.recording', { on }]), 'the app told each time');
}
