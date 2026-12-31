// The launcher's Settings form (app/shared/ui/settings-form.ts): every setting
// of the form before Margin 2 (themes/arcadia/newtab.js), less keep-ready,
// the warm-up and the switch log; what each field saves, checked; the inputs
// the sanitizer allows for it; the view model and the action that run it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settingsFields, saveField, runField, shortcutTaken, shortcutWrong, undoOf, groupsOf, searchFields, wokeText, SHORTCUT_HELP, SETTINGS_CATEGORIES, SETTINGS_CATEGORY_IDS, categoryOf, categoryNamed, fieldsIn, browserFixOf, browserStepsOf, sitesSaid, browserList, BROWSER_NEEDS, type SettingsField } from '../app/shared/ui/settings-form.ts';
import { settingsCategoriesOffered } from '../app/shared/ui/view-model.ts';
import type { CleanElement, CleanNode } from '../app/shared/ui/sanitize.ts';
import type { UiState } from '../app/shared/ui/view-model.ts';
import { sanitizeTemplate } from '../app/shared/ui/sanitize.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { smallState, W } from './ui/fixtures.ts';
import { PACKAGE_THEME_NAMES } from '../app/shared/ui/themes/packages.ts';
import { wrap } from './theme/payloads.ts';

// The core's shortcut defaults for the Mac, as its hello says them (tests/fixtures/shortcut-defaults.json; Windows':
// tests/shortcut-defaults.test.ts).
const MAC_KEYS = JSON.parse(readFileSync(new URL('./fixtures/shortcut-defaults.json', import.meta.url), 'utf8')).mac;
const SAFARI = { sleepTabs: 'close', blockGestures: true, newTabHint: true, search: 'app', shortcuts: MAC_KEYS };
// A browser whose sleeping tabs stay open, discarded (Chrome, Edge: Phase 5's), with Safari's other features.
const DISCARDS = { ...SAFARI, sleepTabs: 'discard' };
// The browsers of Margin.app's hello, one a page's window is its own in: its pages are closed to save memory.
const BROWSERS = [{ id: 'safari', name: 'Safari', engine: 'webkit', tabbed: true }, { id: 'chrome', name: 'Google Chrome', engine: 'chromium', tabbed: false }];
const CHROME = { sleepTabs: false, blockGestures: false, newTabHint: false, search: 'browser', shortcuts: MAC_KEYS };
// A setting saved (each valid value the tests give saves one).
type Saved = { type: 'updateSettings', payload: { patch: Record<string, any> } };
const byId = (fields: SettingsField[]) => Object.fromEntries(fields.map((f) => [f.id, f]));

test('a shortcut already given to another command leaves New Private Window off', () => {
  const keys = (appKeys: Record<string, string>) => settingsFields({ appKeys }, SAFARI).find((f) => f.id === 'privateWindow')!.value;
  assert.equal(keys({}), '⇧⌘N');
  assert.equal(keys({ copyUrl: 'Shift+Meta+KeyN' }), '');
  assert.equal(keys({ copyUrl: 'Shift+Meta+KeyN', privateWindow: 'Alt+Shift+KeyN' }), '⌥⇧N');
});

test('Settings covers today\'s form: theme, search engine, archive, sleep, never-sleep sites, gestures, frame, the ⌘T hint, shortcuts; Wake all where sleeping tabs are discarded', () => {
  const fields = settingsFields({ theme: 'arcadia', archiveAfterHours: 12, neverSleepSites: ['mail.example.com'] }, SAFARI, { browsers: BROWSERS });
  assert.deepEqual(fields.map((f) => `${f.id}:${f.kind}`), [
    'section:appearance:group', 'theme:choice', 'sidebarSide:choice', 'frameWhenHidden:toggle',
    'motionGroup:group', 'pickerFeedback:choice', 'instantHighlights:toggle',
    'section:tabs:group', 'archiveAfterHours:choice', 'favoritesScope:choice', 'memoryGroup:group', 'neverSleepSites:list',
    'linksGroup:group', 'autoPeekPins:toggle', 'newTabHint:toggle', 'searchGroup:group', 'engine:info',
    'trackpadGroup:group', 'blockGestures:toggle', 'swipeNavigation:toggle', 'pullToRefresh:toggle',
    'section:keyboard:group', 'shortcutsHelp:info', 'sidebarShortcut:shortcut', 'nextTab:shortcut', 'prevTab:shortcut', 'nextSpace:shortcut', 'prevSpace:shortcut',
    'appShortcuts:group', 'focusAddress:shortcut', 'copyUrl:shortcut', 'togglePin:shortcut', 'reopenArchived:shortcut', 'littleArc:shortcut', 'privateWindow:shortcut', 'addSplit:shortcut', 'spaceDigits:shortcut', 'itemDigits:shortcut', 'paneFocus:shortcut', 'paneMove:shortcut', 'resetShortcuts:button',
  ]);
  const f = byId(fields);
  assert.deepEqual([f.pullToRefresh.state, f.instantHighlights.state, f.engine.state], ['On', 'Off', ''], 'a switch’s word, Margin’s own');
  assert.deepEqual(f.theme.options.map((o) => [o.id, o.label, o.selected]), Object.entries(PACKAGE_THEME_NAMES).map(([id, name], i) => [id, name, i === 0]));
  assert.equal(f.neverSleepSites.value, 'mail.example.com');
  assert.deepEqual(f.archiveAfterHours.options.map((o) => [o.id, o.label, o.selected]), [['12', 'After 12 hours', true], ['24', 'After 24 hours', false], ['168', 'After 7 days', false], ['720', 'After 30 days', false], ['0', 'Never', false]]);
  assert.deepEqual(byId(settingsFields({ archiveAfterHours: 36 }, SAFARI)).archiveAfterHours.options.map((o) => o.label), ['After 12 hours', 'After 24 hours', 'After 36 hours', 'After 7 days', 'After 30 days', 'Never'], 'a length saved before stays, in its place');
  assert.equal(f.engine.label, 'Searches use Google.', 'over a browser with no engine stored: Safari’s default');
  assert.equal(f.shortcutsHelp.label, SHORTCUT_HELP);
  assert.deepEqual([f.resetShortcuts.title, f.resetShortcuts.label, f.resetShortcuts.disabled], ['All shortcuts', 'Reset Shortcuts', true], 'nothing changed: nothing to reset');
  assert.equal(byId(settingsFields({ sidebarShortcut: 'Alt+KeyD' }, SAFARI)).resetShortcuts.disabled, false);
  assert.ok(f.blockGestures.isToggle && f.theme.isChoice && f.neverSleepSites.isList && f.nextTab.isShortcut && f.appShortcuts.isGroup);
  // Safari closes a sleeping tab (each opens as it's clicked): nothing to wake.
  assert.ok(!('wakeAll' in f));
  // A space shown (each has a theme of its own): the theme store's button, saying which it has; no list, and no imports
  // here (the store's). Without one, the profile's list, as before.
  const spaced = byId(settingsFields({ theme: 'arcadia' }, { ...SAFARI, importThemes: true }, { spaceTheme: 'pixel' }));
  assert.deepEqual([spaced.themeStore.isButton, spaced.themeStore.title, spaced.themeStore.label, spaced.themeStore.status.split('. ')[0]], [true, 'Theme', 'Change Theme…', 'This space uses 8-Bit']);
  assert.ok(!('theme' in spaced) && !('themeImport' in spaced));
  assert.deepEqual([f.theme.label, f.theme.help, 'themeStore' in f], ['Theme', '', false], 'no space: the profile\'s, as before');
  assert.equal(byId(settingsFields({ theme: 'arcadia' }, SAFARI, { spaceTheme: 'gone' })).themeStore.status.split('. ')[0], 'This space uses Arcadia', 'one not there: Arcadia');
  const discards = byId(settingsFields({}, DISCARDS));
  assert.ok(discards.wakeAll?.isButton, 'Wake all where they\'re discarded');
  // Never unload these sites: where a browser whose pages have windows of their own can be used (installed, as the app says).
  const sites = (browserSetup?: unknown, browsers = BROWSERS) => 'neverSleepSites' in byId(settingsFields({ browserSetup }, SAFARI, { browsers }));
  const chromeHere = (installed: boolean) => ({ browsers: [{ id: 'safari', name: 'Safari', installed: true }, { id: 'chrome', name: 'Google Chrome', installed }] });
  assert.deepEqual([sites(), sites(chromeHere(true)), sites(chromeHere(false)), sites(undefined, [BROWSERS[0]])], [true, true, false, false]);
  // Gone from the form: keep-ready, the warm-up, the switch log.
  for (const id of ['keepLeftTabReadyMinutes', 'warmUpTabs', 'switchLog']) assert.ok(!(id in f), id);
  // Chrome: no sleeping tabs, gestures or ⌘T hint; and no full-screen pair any more (Margin full screen and "only in
  // full screen" went with the hosted design: decisions/2026-12-18-chromium-old-fullscreen-removed.md).
  const chrome = byId(settingsFields({}, CHROME));
  for (const id of ['marginFullscreenAuto', 'fullscreenOnly']) assert.ok(!(id in chrome), id);
  for (const id of ['sleepAfterHours', 'neverSleepSites', 'wakeAll', 'blockGestures', 'newTabHint']) assert.ok(!(id in chrome), id);
  assert.match(chrome.engine.label, /search engine chosen in Chrome’s settings/);
  // Gestures off: swipe and pull can't be changed.
  const off = byId(settingsFields({ blockGestures: false }, SAFARI));
  assert.equal(off.swipeNavigation.disabled, true);
  assert.equal(off.pullToRefresh.disabled, true);
  // A shortcut being recorded shows empty.
  assert.equal(byId(settingsFields({}, SAFARI, { recording: 'nextTab' })).nextTab.value, '');
});

test('Settings: what a field saves is checked against the field, never taken from the theme', () => {
  const f = byId(settingsFields({ theme: 'arcadia', shortcuts: {} }, SAFARI, { browsers: BROWSERS }));
  assert.deepEqual(saveField(f.archiveAfterHours, '24', {}), { type: 'updateSettings', payload: { patch: { archiveAfterHours: 24 } } }, 'kept as a number of hours');
  assert.deepEqual((saveField(f.archiveAfterHours, '0', {}) as Saved).payload.patch, { archiveAfterHours: 0 }, 'never');
  for (const bad of ['-1', '', 'x', 'Infinity', '9999', '12']) assert.equal(saveField(f.archiveAfterHours, bad, {}), null, `${bad}: not one offered, or the one chosen`);
  // A number (a theme's own setting): within its bounds.
  const n = (min: number, max: number, step: string) => ({ ...f.archiveAfterHours, id: 'some', kind: 'number', min, max, step }) as SettingsField;
  assert.deepEqual((saveField(n(1, 720, ''), '9999', {}) as Saved).payload.patch, { some: 720 }, 'clamped');
  assert.deepEqual((saveField(n(1, 720, ''), '2.6', {}) as Saved).payload.patch, { some: 3 }, 'whole');
  assert.deepEqual((saveField(n(0, 720, 'any'), '0.5', {}) as Saved).payload.patch, { some: 0.5 }, 'any step');
  for (const bad of ['-1', '', 'x', 'Infinity']) assert.equal(saveField(n(0, 720, ''), bad, {}), null, bad);
  assert.deepEqual((saveField(f.blockGestures, false, {}) as Saved).payload.patch, { blockGestures: false });
  assert.equal(saveField(f.blockGestures, 'false', {}), null, 'a toggle takes a boolean');
  assert.deepEqual((saveField(f.theme, 'pixel', {}) as Saved).payload.patch, { theme: 'pixel' });
  assert.equal(saveField(f.theme, 'evil', {}), null, 'only a listed theme');
  assert.equal(saveField(f.theme, 'arcadia', {}), null, 'the one already chosen: nothing');
  assert.deepEqual((saveField(f.neverSleepSites, 'https://Mail.Example.com/x\nnews.test, bad host!', {}) as Saved).payload.patch, { neverSleepSites: ['mail.example.com', 'news.test'] });
  assert.deepEqual((saveField(f.sidebarShortcut, 'Alt+KeyD', {}) as Saved).payload.patch, { sidebarShortcut: 'Alt+KeyD' });
  const nav = (saveField(f.nextTab, 'Ctrl+Alt+KeyN', { shortcuts: {} }) as Saved).payload.patch.shortcuts;
  assert.equal(nav.nextTab, 'Ctrl+Alt+KeyN');
  assert.ok(['prevTab', 'nextSpace', 'prevSpace'].every((k) => typeof nav[k] === 'string'), 'the others kept');
  assert.equal(saveField(f.nextTab, 'nonsense', {}), null);
  // Delete turns any of them off, as the line over them says: the sidebar's key too, held over every page.
  assert.deepEqual((saveField(f.sidebarShortcut, '', {}) as Saved).payload.patch, { sidebarShortcut: '' });
  assert.equal((saveField(f.nextTab, '', { shortcuts: {} }) as Saved).payload.patch.shortcuts.nextTab, '');
  const off = byId(settingsFields({ sidebarShortcut: '', shortcuts: { nextTab: '' } }, SAFARI));
  assert.deepEqual([off.sidebarShortcut, off.nextTab, off.prevTab].map((x) => [x.value, x.placeholder]), [['', 'Off'], ['', 'Off'], ['⌥⌘↑', 'Off']]);
  assert.equal(off.resetShortcuts.disabled, false, 'Reset brings them back');
  assert.equal(shortcutTaken('nextTab', 'Alt+KeyS', { sidebarShortcut: '' }, MAC_KEYS), null, 'and its key is free for another');
  assert.equal(saveField(f.engine, 'x', {}), null, 'a paragraph saves nothing');
  const disabled = byId(settingsFields({ blockGestures: false }, SAFARI)).swipeNavigation;
  assert.equal(saveField(disabled, true, {}), null, 'a disabled field saves nothing');
  assert.match(shortcutTaken('nextTab', 'Alt+KeyS', {}, MAC_KEYS)!, /already used for “Show or hide the sidebar”/);
  assert.equal(shortcutTaken('sidebarShortcut', 'Alt+KeyS', {}, MAC_KEYS), null, 'its own');
  assert.match(shortcutTaken('nextTab', 'Meta+KeyT', {}, MAC_KEYS)!, /New tab/);
  assert.deepEqual(runField(byId(settingsFields({}, DISCARDS)).wakeAll), { type: 'wakeSleeping', payload: {} });
  assert.equal(runField(f.resetShortcuts, MAC_KEYS), null, 'nothing changed: nothing to reset');
  assert.equal((runField(byId(settingsFields({ sidebarShortcut: 'Alt+KeyD' }, SAFARI)).resetShortcuts, MAC_KEYS) as Saved).payload.patch.sidebarShortcut, 'Alt+KeyS');
  assert.equal(runField(f.theme), null);
  assert.deepEqual([wokeText(2), wokeText(1), wokeText(0), wokeText(undefined)], ['Woke 2 tabs.', 'Woke 1 tab.', 'No tabs are asleep.', 'Couldn’t reach Margin.']);
});

test('Settings inputs: each of Margin\'s on its own element, their options and text Margin\'s, inside a guarded part', () => {
  const r = sanitizeTemplate(wrap(`<template m-part="settings"><div>
    <input m-input="setting-number" type="number"><input m-input="setting-toggle"><input m-input="setting-shortcut">
    <select m-input="setting-choice"><option value="x">Evil</option></select>
    <textarea m-input="setting-list" rows="3">typed by the theme <b>x</b></textarea>
    <textarea>a plain one</textarea><select><option>plain</option></select>
    <input m-input="setting-list"><select m-input="setting-number"></select>
    <span>Delete everything</span></div></template>`));
  assert.deepEqual(r.errors, []);
  const els: CleanElement[] = [];
  // A node of the kept tree (a text has no children), from its root (there: no errors).
  const walk = (n: { type: string, children?: CleanNode[] }) => { if (n.type === 'el') els.push(n as CleanElement); for (const c of n.children ?? []) walk(c); };
  walk(r.tree!);
  const inputs = els.filter((e) => ['input', 'select', 'textarea'].includes(e.name)).map((e) => `${e.name}:${e.attrs.find(([k]) => k === 'm-input')?.[1]}:${e.children.length}`);
  assert.deepEqual(inputs, ['input:setting-number:0', 'input:setting-toggle:0', 'input:setting-shortcut:0', 'select:setting-choice:0', 'textarea:setting-list:0']);
  assert.ok(!els.find((e) => e.name === 'input' && e.attrs.some(([k]) => k === 'type')), 'their type is Margin\'s to set');
  assert.ok(r.removed.some((x) => /Delete everything/.test(x.name)), 'a static word in the settings part goes');
  assert.ok(!JSON.stringify(r.tree).includes('Evil') && !JSON.stringify(r.tree).includes('typed by the theme'));
});

test('Settings in the view model: on Margin\'s own pages, while open; its buttons are the only settings.run arguments', () => {
  const state = { ...smallState(), settings: { ...smallState().settings, theme: 'arcadia' } };
  const vm = (ui: UiState) => buildViewModel({ state, ui: { windowId: W, ...ui }, platform: { browser: 'safari', os: 'mac', features: DISCARDS } });
  assert.equal(vm({}).settingsForm, null, 'a web page');
  assert.equal(vm({ launcherPage: true }).settingsForm, null, 'closed');
  assert.equal(vm({ launcherPage: true }).launcher!.settingsOpen, false); // a launcher page: it has its launcher
  // (Every page as the person keeps the sidebar, Margin's own too: 2026-11-25, every tab can hide it.)
  assert.equal(vm({ launcherPage: true }).window.sidebar, 'hidden', 'the launcher as any page: Keep open off, hidden');
  assert.equal(buildViewModel({ state: { ...state, settings: { ...state.settings, sidebarPinnedOpen: true } }, ui: { windowId: W, launcherPage: true }, platform: { browser: 'safari', os: 'mac', features: DISCARDS } }).window.sidebar, 'open', 'Keep open on: beside it');
  assert.equal(vm({}).window.sidebar, 'hidden');
  const open = vm({ launcherPage: true, settingsOpen: true });
  assert.equal(open.launcher!.settingsOpen, true);
  // Open: the form is there.
  assert.ok(open.settingsForm!.fields.some((f) => f.id === 'wakeAll'));
  const buttons = open.settingsForm!.fields.filter((f) => f.isButton).map((f) => f.id);
  const ctx = contextFromState(state, [], { settingIds: buttons });
  assert.deepEqual(checkAction('settings.run', 'wakeAll', ctx), { ok: true });
  assert.equal(checkAction('settings.run', 'theme', ctx).ok, false, 'not a button');
  assert.equal(checkAction('settings.run', 'wakeAll', contextFromState(state)).ok, false, 'not while the form is closed');
  assert.deepEqual(requestFor('settings.open', undefined, { state, ui: { windowId: 7 } }), { kind: 'send', type: 'openLauncher', payload: { windowId: 7, settings: true } });
});

test('the Settings page\'s categories: what a person changes most first; every field in one, in the form\'s order', () => {
  assert.deepEqual(SETTINGS_CATEGORIES.map((c) => c.id), [...SETTINGS_CATEGORY_IDS], 'the action\'s ids (ui/actions.ts) are the categories\'');
  assert.deepEqual(SETTINGS_CATEGORIES.map((c) => c.label), ['Appearance', 'Tabs', 'Browsers', 'Keyboard', 'Apps & Startup', 'AI']);
  const theme = { id: 'arcadia', name: 'Arcadia', settings: { sidebarWidth: { type: 'number', label: 'Sidebar width', default: 260, min: 160, max: 500 } } };
  const all = settingsFields({ theme: 'arcadia' }, { ...DISCARDS, importThemes: true, userThemes: [{ id: 'mine', name: 'Mine', version: '1.0.0' }] }, { theme, browsers: BROWSERS });
  const ids = (category: Parameters<typeof fieldsIn>[1]) => fieldsIn(all, category).map((f) => f.id);
  assert.deepEqual(ids('appearance'), ['theme', 'sidebarSide', 'frameWhenHidden', 'motionGroup', 'pickerFeedback', 'instantHighlights', 'themesGroup', 'themeImport', 'themeImportAbout', 'themeLink', 'themeLinkAbout', 'userTheme:mine', 'removeTheme:mine'], 'no sidebar width (its edge sets it), and no group for a theme with nothing else');
  // A theme loaded unpacked (docs/THEME-STORE.md §1): said so, with Unlink before Remove.
  const linked = settingsFields({ theme: 'arcadia' }, { ...DISCARDS, importThemes: true, userThemes: [{ id: 'mine', name: 'Mine', version: '1.0.0', linked: true }] }, { theme });
  const appearance = fieldsIn(linked, 'appearance');
  assert.deepEqual(appearance.map((f) => f.id).filter((id) => /Theme:|theme(Import|Link)/.test(id)), ['themeImport', 'themeImportAbout', 'themeLink', 'themeLinkAbout', 'userTheme:mine', 'unlinkTheme:mine', 'removeTheme:mine']);
  assert.match(appearance.find((f) => f.id === 'userTheme:mine')!.label, / · linked to its folder$/);
  assert.equal(appearance.find((f) => f.id === 'unlinkTheme:mine')!.label, 'Unlink “Mine”');
  assert.deepEqual(ids('tabs'), ['archiveAfterHours', 'favoritesScope', 'memoryGroup', 'neverSleepSites', 'wakeAll']);
  assert.deepEqual(ids('browsing'), ['linksGroup', 'autoPeekPins', 'newTabHint', 'searchGroup', 'engine', 'trackpadGroup', 'blockGestures', 'swipeNavigation', 'pullToRefresh']);
  assert.deepEqual(ids('keyboard'), ['shortcutsHelp', 'sidebarShortcut', 'nextTab', 'prevTab', 'nextSpace', 'prevSpace', 'appShortcuts', 'focusAddress', 'copyUrl', 'togglePin', 'reopenArchived', 'littleArc', 'privateWindow', 'addSplit', 'spaceDigits', 'itemDigits', 'paneFocus', 'paneMove', 'resetShortcuts'], 'its own heading goes: the page says Keyboard');
  const shown = new Set(SETTINGS_CATEGORY_IDS.flatMap((c) => fieldsIn(all, c as any).map((f) => f.id)));
  assert.deepEqual(all.map((f) => f.id).filter((id) => !shown.has(id)), ['section:appearance', 'section:tabs', 'section:keyboard'], 'no field lost: only the categories\' own headings, the page\'s title');
  assert.equal(categoryOf('anything-new'), 'appearance', 'a field not listed still shows');
  assert.equal(categoryNamed('keyboard'), 'keyboard');
  assert.equal(categoryNamed('__proto__'), 'appearance');
  assert.equal(categoryNamed(null), 'appearance');
});

test('Space transition (Settings › Appearance): offered where Margin.app takes the old theme apart (the Mac\'s window), with a Preview; one not known shown as the circle; saved as chosen', () => {
  const mac = byId(settingsFields({ spaceTransition: 'cloth' }, { ...SAFARI, spaceTransitions: true }));
  assert.equal(mac.spaceTransition.kind, 'choice');
  assert.deepEqual(mac.spaceTransition.options.map((o) => o.id), ['fade', 'circle', 'off', 'snap', 'cloth', 'shatter', 'burn', 'ripple', 'shuffle']);
  assert.equal(mac.spaceTransition.options.find((o) => o.selected)?.id, 'cloth');
  assert.equal(mac.previewTransition.kind, 'button');
  assert.deepEqual([categoryOf('spaceTransition'), categoryOf('previewTransition')], ['appearance', 'appearance']);
  for (const bad of [undefined, 'fire', 3, null]) assert.equal(byId(settingsFields({ spaceTransition: bad }, { ...SAFARI, spaceTransitions: true })).spaceTransition.value, 'fade', String(bad));
  const elsewhere = byId(settingsFields({ spaceTransition: 'cloth' }, SAFARI));
  assert.equal(elsewhere.spaceTransition, undefined, 'not where the app has no effects (a browser\'s overlay, Windows)');
  assert.equal(elsewhere.previewTransition, undefined);
  assert.deepEqual((saveField(mac.spaceTransition, 'shuffle', { spaceTransition: 'cloth' }) as Saved).payload.patch, { spaceTransition: 'shuffle' });
  assert.equal(saveField(mac.spaceTransition, 'fire', {}), null, 'not one Margin has: not saved');
  assert.equal(saveField(mac.spaceTransition, 'cloth', {}), null, 'the one chosen already: nothing to save');
});

test('instant highlights are opt-in across themes and save only a boolean', () => {
  const setting = (value?: unknown) => byId(settingsFields({ instantHighlights: value }, SAFARI)).instantHighlights;
  assert.equal(categoryOf('instantHighlights'), 'appearance');
  assert.equal(setting().checked, false);
  assert.equal(setting('true').checked, false);
  assert.equal(setting(true).checked, true);
  for (const value of [true, false]) {
    assert.deepEqual((saveField(setting(!value), value, {}) as Saved).payload.patch, { instantHighlights: value });
  }
  assert.equal(saveField(setting(), 'true', {}), null);
});

test('Swipe Feedback defaults to Subtle on supported hosts and saves only valid modes', () => {
  const field = (value: unknown) => byId(settingsFields({ swipeFeedback: value }, { ...SAFARI, haptics: true })).swipeFeedback;
  assert.equal(byId(settingsFields({}, SAFARI)).swipeFeedback, undefined);
  assert.equal(categoryOf('swipeFeedback'), 'appearance');
  for (const value of [undefined, null, 'strong', 1]) assert.equal(field(value).value, 'subtle');
  assert.deepEqual(field('subtle').options.map(o => [o.id, o.selected]), [['off', false], ['subtle', true], ['enhanced', false]]);
  for (const value of ['off', 'subtle', 'enhanced']) {
    const before = value === 'off' ? 'enhanced' : 'off';
    assert.deepEqual((saveField(field(before), value, {}) as Saved).payload.patch, { swipeFeedback: value });
    assert.equal(saveField(field(value), value, {}), null);
  }
  assert.equal(saveField(field('off'), 'strong', {}), null);
});

test('Edit Theme Color\'s ticks (M2.9 step 6): haptics offered only where Margin.app plays them; a value not offered shown as Automatic; saved as chosen', () => {
  const mac = byId(settingsFields({ pickerFeedback: 'haptics' }, { ...SAFARI, haptics: true })).pickerFeedback;
  assert.deepEqual(mac.options.map((o) => [o.id, o.selected]), [['auto', false], ['haptics', true], ['sound', false], ['off', false]]);
  assert.equal(mac.options[0].label, 'Automatic');
  assert.match(mac.help, /Automatic: haptics on a trackpad, a click with a mouse\./, 'said under it, where it isn\'t cut off');
  assert.equal(categoryOf('pickerFeedback'), 'appearance');
  const elsewhere = byId(settingsFields({ pickerFeedback: 'haptics' }, SAFARI)).pickerFeedback;
  assert.deepEqual(elsewhere.options.map((o) => [o.id, o.label]), [['auto', 'A click'], ['off', 'Off']], 'no haptics where none play, and no two choices that do the same');
  assert.equal(elsewhere.value, 'auto', 'haptics saved, none here: Automatic');
  for (const bad of [undefined, 'loud', 3, null]) assert.equal(byId(settingsFields({ pickerFeedback: bad }, SAFARI)).pickerFeedback.value, 'auto', String(bad));
  const saved = saveField(mac, 'off', { pickerFeedback: 'haptics' }) as Saved;
  assert.deepEqual(saved.payload.patch, { pickerFeedback: 'off' });
  assert.equal(saveField(elsewhere, 'haptics', {}), null, 'not offered: not saved');
  assert.equal(saveField(mac, 'haptics', {}), null, 'the one chosen already: nothing to save');
  assert.deepEqual((saveField(mac, 'sound', {}) as Saved).payload.patch, { pickerFeedback: 'sound' });
});

test('the Settings page in the view model: its categories and the one shown; the fields of that one for a theme that draws them, all for one that doesn\'t', () => {
  const state = { ...smallState(), settings: { ...smallState().settings, theme: 'arcadia' } };
  const vm = (ui: UiState) => buildViewModel({ state, ui: { windowId: W, ...ui }, platform: { browser: 'safari', os: 'mac', features: SAFARI } });
  assert.equal(vm({ launcherPage: true }).settingsTab, null, 'the launcher: no Settings page');
  assert.equal(vm({ settingsPage: true }).settingsTab, null, 'not on a web page');
  const page = vm({ launcherPage: true, settingsPage: true, settingsNav: true });
  assert.equal(page.settingsTab!.title, 'Settings');
  assert.deepEqual(page.settingsTab!.categories.map((c) => [c.id, c.selected]), [['appearance', true], ['tabs', false], ['browsing', false], ['keyboard', false]]);
  assert.equal(page.settingsTab!.current.id, 'appearance');
  assert.deepEqual(page.settingsForm!.fields.map((f) => f.id), ['theme', 'sidebarSide', 'frameWhenHidden', 'motionGroup', 'pickerFeedback', 'instantHighlights']);
  assert.deepEqual(page.settingsForm!.groups.map((g) => [g.label, g.fields.map((f) => f.id)]), [['', ['theme', 'sidebarSide', 'frameWhenHidden']], ['Motion and feel', ['pickerFeedback', 'instantHighlights']]], 'the same rows as cards, under their headings');
  const keys = vm({ launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'keyboard' });
  assert.equal(keys.settingsTab!.current.label, 'Keyboard');
  assert.ok(keys.settingsTab!.categories.find((c) => c.id === 'keyboard')!.isKeyboard);
  assert.ok(keys.settingsForm!.fields.every((f) => f.isShortcut || ['shortcutsHelp', 'resetShortcuts', 'appShortcuts'].includes(f.id)));
  const plain = vm({ launcherPage: true, settingsPage: true, settingsCategory: 'keyboard' });
  assert.ok(plain.settingsForm!.fields.some((f) => f.id === 'theme') && plain.settingsForm!.fields.some((f) => f.id === 'nextTab'), 'a theme with no categories: the whole form');
  // Settings under the search field: not in Margin.app's window (its own tab there).
  assert.equal(vm({ launcherPage: true }).launcher!.hasSettings, true);
  assert.equal(vm({ launcherPage: true, appWindow: true }).launcher!.hasSettings, false);
  // The category asked for: only one of the list.
  const ctx = contextFromState(state);
  assert.deepEqual(checkAction('settings.category', 'tabs', ctx), { ok: true });
  assert.equal(checkAction('settings.category', 'evil', ctx).ok, false);
  assert.equal(checkAction('settings.category', undefined, ctx).ok, false);
  assert.deepEqual(requestFor('settings.category', 'tabs', { state, ui: { windowId: 7 } }), { kind: 'local', name: 'settings.category', arg: 'tabs' });
});

test('Settings: Margin.app\'s own keys (⌘L, ⌘D, ⌃1–9, ⌘1–9…) can be changed or turned off, and reach the app as its keys', async () => {
  const { keyBindings } = await import('../extension/background/link.ts');
  const f = byId(settingsFields({}, SAFARI));
  assert.deepEqual([f.togglePin.value, f.focusAddress.value, f.spaceDigits.value, f.itemDigits.value, f.addSplit.value], ['⌘D', '⌘L', '⌃1–9', '⌘1–9', '⌃⇧=']);
  // Another combination; a numbered one takes its digit's modifiers for 1–9 (any digit pressed).
  assert.deepEqual((saveField(f.togglePin, 'Alt+Meta+KeyP', {}) as Saved).payload.patch.appKeys.togglePin, 'Alt+Meta+KeyP');
  assert.equal((saveField(f.itemDigits, 'Alt+Meta+Digit7', {}) as Saved).payload.patch.appKeys.itemDigits, 'Alt+Meta+Digit1');
  assert.equal(saveField(f.itemDigits, 'Alt+Meta+KeyP', {}), null, 'a numbered key needs a digit');
  // Off.
  const off = (saveField(f.togglePin, '', {}) as Saved).payload.patch.appKeys;
  assert.equal(off.togglePin, '');
  assert.equal(off.copyUrl, 'Shift+Meta+KeyC', 'the others kept');
  const shown = byId(settingsFields({ appKeys: off }, SAFARI));
  assert.equal(shown.togglePin.value, '');
  assert.equal(shown.togglePin.placeholder, 'Off');
  // Ask Smart Intelligence's (docs/BRIEF.md): where Margin has it, and while it's on.
  const smart = { ...SAFARI, briefAi: {} };
  assert.equal(byId(settingsFields({}, smart)).askIntelligence.value, '⌃⌘I');
  for (const [settings, platform] of [[{}, SAFARI], [{ smartAsk: false }, smart], [{ smartIntelligence: false }, smart]] as const)
    assert.equal(settingsFields(settings, platform).some((x) => x.id === 'askIntelligence'), false, 'no key for what isn\'t there');
  // Ask itself, and the theme's two: only where the app has them (`features.ask`, `features.themeChanges`) and says a key.
  const earlier = { ...MAC_KEYS, defaults: { ...MAC_KEYS.defaults } };
  delete earlier.defaults['edit-theme'];
  delete earlier.defaults['theme-changes'];
  const all = byId(settingsFields({}, { ...SAFARI, ask: true, themeChanges: true }));
  assert.deepEqual([all.askIntelligence, all.editTheme, all.themeChanges].map((x) => [x.label, x.value]), [['Ask', '⌃⌘I'], ['Edit the theme', '⌃⌘E'], ['Show the theme’s changes', '⌃⇧⌘E']]);
  assert.equal((saveField(all.editTheme, 'Alt+Meta+KeyE', {}) as Saved).payload.patch.appKeys.editTheme, 'Alt+Meta+KeyE');
  for (const platform of [SAFARI, { ...SAFARI, shortcuts: earlier }, { ...SAFARI, themeChanges: true, shortcuts: earlier }]) {
    const ids = settingsFields({}, platform).map((x) => x.id);
    assert.ok(!ids.includes('editTheme') && !ids.includes('themeChanges'), 'off: no row');
  }
  assert.equal(shortcutTaken('togglePin', 'Ctrl+Meta+KeyE', {}, earlier), null, 'and its key is free');
  assert.match(shortcutTaken('togglePin', 'Ctrl+Meta+KeyE', {}, MAC_KEYS)!, /Edit the theme/);
  // Taken: a numbered key's nine combinations count.
  assert.match(shortcutTaken('togglePin', 'Meta+Digit3', {}, MAC_KEYS)!, /already used for “Go to favorite, pin or tab 1–9”/);
  assert.equal(shortcutTaken('itemDigits', 'Meta+Digit4', {}, MAC_KEYS), null, 'its own');
  assert.match(shortcutTaken('spaceDigits', 'Meta+Digit2', {}, MAC_KEYS)!, /favorite, pin or tab/);
  assert.match(shortcutTaken('copyUrl', 'Alt+KeyS', {}, MAC_KEYS)!, /sidebar/);
  // Reset: their defaults too.
  assert.equal((runField(shown.resetShortcuts, MAC_KEYS) as Saved).payload.patch.appKeys.togglePin, 'Meta+KeyD');
  // What the app is told: every one named, [] off (so it never falls back to its default), the digits one each.
  const keys = keyBindings({ appKeys: { togglePin: '', itemDigits: 'Alt+Meta+Digit1' } });
  assert.deepEqual(keys['toggle-pin'], []);
  assert.deepEqual(keys['focus-address'], ['Meta+KeyL']);
  assert.deepEqual(keys['item-1'], ['Alt+Meta+Digit1']);
  assert.deepEqual(keys['item-9'], ['Alt+Meta+Digit9']);
  assert.deepEqual(keys['space-3'], ['Ctrl+Digit3']);
  const none = keyBindings({ appKeys: { spaceDigits: '' } });
  assert.deepEqual(Array.from({ length: 9 }, (_, i) => none[`space-${i + 1}`]), Array(9).fill([]));
  // A split's keys (docs/FLEX-SPLIT.md step 4): a combination with an arrow, its modifiers for the four arrows.
  assert.deepEqual([f.paneFocus.value, f.paneMove.value], ['⌃⌥ ←→↑↓', '⌃⌥⇧ ←→↑↓']);
  assert.equal((saveField(f.paneFocus, 'Alt+Meta+ArrowUp', {}) as Saved).payload.patch.appKeys.paneFocus, 'Alt+Meta+ArrowLeft');
  assert.equal(saveField(f.paneFocus, 'Ctrl+Alt+KeyP', {}), null, 'an arrow key needs an arrow');
  assert.deepEqual(['left', 'right', 'up', 'down'].map((d) => keys[`focus-pane-${d}`]), [['Ctrl+Alt+ArrowLeft'], ['Ctrl+Alt+ArrowRight'], ['Ctrl+Alt+ArrowUp'], ['Ctrl+Alt+ArrowDown']]);
  assert.deepEqual(keys['move-pane-down'], ['Ctrl+Alt+Shift+ArrowDown']);
  assert.match(shortcutTaken('copyUrl', 'Ctrl+Alt+ArrowDown', {}, MAC_KEYS)!, /Go to the pane beside/, 'its four combinations count');
  assert.deepEqual(['left', 'right', 'up', 'down'].map((d) => keyBindings({ appKeys: { paneMove: '' } })[`move-pane-${d}`]), Array(4).fill([]), 'off: none');
});

test('Settings: no setting for how a split\'s pane opens to fit its app (its arrow only, docs/FLEX-SPLIT.md step 1)', () => {
  const state = { ...smallState(), settings: { ...smallState().settings, theme: 'arcadia' } };
  const vm = (features: Record<string, unknown>) => buildViewModel({ state, ui: { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'apps' }, platform: { browser: 'safari', os: 'mac', features } });
  assert.ok(!vm({ ...SAFARI, appDock: true, splitPanes: true }).settingsForm!.fields.some((x) => x.id === 'splitExpand'));
  // Panes laid out without the Dock setting (Margin.app elsewhere than the Mac): no Apps category, nothing in it.
  assert.ok(!vm({ ...SAFARI, splitPanes: true }).settingsTab!.categories.some((c) => c.id === 'apps'));
  assert.ok(!settingsFields({}, SAFARI).some((x) => x.id === 'splitExpand'));
});

test('Settings › Browsing (Margin.app on the Mac): open links from other apps in Margin, as macOS says it; nowhere else', () => {
  const f = (settings: Record<string, unknown>) => settingsFields(settings, { ...SAFARI, defaultBrowser: true }).find((x) => x.id === 'defaultBrowser');
  assert.equal(f({})!.kind, 'toggle');
  assert.equal(f({})!.checked, false, 'not said: off');
  assert.equal(f({ defaultBrowser: true })!.checked, true, 'macOS says Margin is the default');
  assert.match(f({})!.label, /Open links from other apps in Margin/);
  assert.deepEqual((saveField(f({})!, true, {}) as { payload: { patch: unknown } }).payload.patch, { defaultBrowser: true });
  assert.equal(categoryOf('defaultBrowser'), 'browsing');
  assert.ok(!settingsFields({}, SAFARI).some((x) => x.id === 'defaultBrowser'), 'a browser\'s Settings: never');
  assert.match(f({})!.help!, /Makes Margin your default browser\. macOS asks you to confirm\./);
  assert.match(f({ defaultBrowser: true })!.help!, /Turned off, the one you had before opens them again\./);
  // macOS's own question up: what was asked, and that it waits for the answer.
  assert.deepEqual([f({ defaultBrowser: false, defaultBrowserPending: true })!.checked, f({ defaultBrowser: false, defaultBrowserPending: true })!.help], [true, 'Waiting for your answer to macOS…']);
  // Windows' own window: Windows' setting, its page in Settings (only the person chooses there).
  const win = settingsFields({ defaultBrowser: true }, { ...SAFARI, defaultBrowser: true }, { os: 'win' }).find((x) => x.id === 'defaultBrowser')!;
  assert.equal(win.checked, true, 'Windows says Margin is the default');
  assert.match(win.help!, /Windows changes this in Settings › Default apps, which Margin opens for you\./);
  assert.doesNotMatch(win.help!, /macOS|Safari/);
});

test('Settings › Browsing (Margin.app on the Mac): links from other apps in a quick window, on unless turned off; nowhere else', () => {
  const f = (settings: Record<string, unknown>) => settingsFields({ defaultBrowser: true, ...settings }, { ...SAFARI, defaultBrowser: true, quickWindows: true }).find((x) => x.id === 'quickWindows');
  assert.equal(f({})!.kind, 'toggle');
  assert.equal(f({})!.checked, true, 'not said: on');
  assert.equal(f({ quickWindows: false })!.checked, false);
  assert.match(f({})!.label, /Open links from other apps in a quick window/);
  assert.match(f({})!.help!, /^A small window over the app you’re in, for spaces that use Safari\./);
  const waits = f({ defaultBrowser: false })!;
  assert.ok(waits.disabled && /turn on the setting above first/.test(waits.help), 'Margin gets no such links yet: said, and nothing to change');
  // With no space of Safari's it does nothing: there still, greyed, and it says why.
  const among = (browsers: (string | undefined)[]) => settingsFields({}, { ...SAFARI, quickWindows: true }, { airTraffic: { spaces: browsers.map((browser) => ({ browser })) } }).find((x) => x.id === 'quickWindows')!;
  assert.deepEqual([among(['chrome', 'safari']).disabled, among(['chrome', undefined]).disabled, among(['chrome', 'firefox']).disabled], [false, false, true]);
  assert.match(among(['chrome']).help, /^Only for spaces that use Safari, and none of yours does\./);
  assert.equal(saveField(among(['chrome']), false, {}), null, 'nothing to save');
  assert.deepEqual((saveField(f({})!, false, {}) as { payload: { patch: unknown } }).payload.patch, { quickWindows: false });
  assert.equal(categoryOf('quickWindows'), 'browsing');
  const ids = settingsFields({}, { ...SAFARI, defaultBrowser: true, quickWindows: true }).map((x) => x.id);
  assert.equal(ids.indexOf('quickWindows'), ids.indexOf('defaultBrowser') + 1, 'right under the default browser\'s switch');
  assert.ok(!settingsFields({}, { ...SAFARI, defaultBrowser: true }).some((x) => x.id === 'quickWindows'), 'a platform that makes none (Windows, a browser\'s Settings): never');
});

test('Settings › Browsing (Margin on Windows): open Margin at sign-in, as Windows has it; turned off in Windows\' Startup settings: said, never overridden', () => {
  const f = (settings: Record<string, unknown>) => settingsFields(settings, { ...SAFARI, openAtSignIn: true }).find((x) => x.id === 'openAtSignIn');
  assert.equal(f({})!.kind, 'toggle');
  assert.equal(f({})!.checked, false, 'not said: off');
  assert.equal(f({ openAtSignIn: true })!.checked, true, 'registered: on');
  assert.match(f({})!.label, /Open Margin at sign-in/);
  assert.equal(f({})!.disabled, false);
  assert.deepEqual((saveField(f({})!, true, {}) as { payload: { patch: unknown } }).payload.patch, { openAtSignIn: true });
  const off = f({ openAtSignIn: false, openAtSignInTurnedOff: true })!;
  assert.ok(off.disabled && !off.checked, 'turned off in Windows: the switch can\'t override it');
  assert.match(off.help, /Settings › Apps › Startup/, 'pointed there');
  assert.equal(categoryOf('openAtSignIn'), 'browsing');
  assert.ok(!settingsFields({}, SAFARI).some((x) => x.id === 'openAtSignIn'), 'elsewhere: never');
});

test('Settings › Tabs, "Use less memory" (Margin.app\'s window on the Mac: its pages without the JavaScript JIT): on unless turned off, as this start has it; never elsewhere', () => {
  const mac = { ...SAFARI, saveMemory: true };
  const f = (settings: Record<string, unknown>) => byId(settingsFields(settings, mac)).saveMemory!;
  // On by default, this start the same: said to apply at the next start, nothing more.
  const on = f({ pageJIT: 'off' });
  assert.equal(on.kind, 'toggle');
  assert.ok(on.checked && !on.disabled, 'on by default');
  assert.match(on.label, /^Use less memory for Margin’s own pages$/);
  assert.match(on.help, /^About half as much .* Applies the next time Margin opens\.$/);
  assert.equal(f({}).checked, true, 'unsaid by the app (a test\'s): the setting as it is');
  assert.deepEqual((saveField(on, false, {}) as { payload: { patch: unknown } }).payload.patch, { saveMemory: false });
  // Turned off (the JIT on) while this start has it on, and the other way: said for the next start.
  const turnedOff = f({ saveMemory: false, pageJIT: 'off' });
  assert.ok(!turnedOff.checked && / This change applies the next time Margin opens\.$/.test(turnedOff.help), turnedOff.help);
  const turnedOn = f({ saveMemory: true, pageJIT: 'on' });
  assert.ok(turnedOn.checked && / This change applies the next time Margin opens\.$/.test(turnedOn.help), turnedOn.help);
  assert.ok(!/This change/.test(f({ saveMemory: false, pageJIT: 'on' }).help), 'off and off: nothing pending');
  assert.deepEqual((saveField(turnedOff, true, {}) as { payload: { patch: unknown } }).payload.patch, { saveMemory: true });
  // The app couldn't (no switch on this macOS), or its pages stopped with it: off and can't be turned on, said why.
  const none = f({ pageJIT: 'unavailable' });
  assert.ok(none.disabled && !none.checked && /Not available on this version of macOS/.test(none.help), none.help);
  const failed = f({ saveMemory: true, pageJIT: 'failed' });
  assert.ok(failed.disabled && !failed.checked && /stopped with it on this version of macOS\. Margin tries again after macOS is updated\./.test(failed.help), failed.help);
  assert.equal(saveField(failed, true, {}), null, 'a disabled field saves nothing');
  // In Tabs, under Memory; never where the app doesn't run its own pages (a browser's Settings, Windows).
  assert.equal(categoryOf('saveMemory'), 'tabs');
  assert.deepEqual(settingsFields({}, { ...DISCARDS, saveMemory: true }).map((x) => x.id).filter((id) => categoryOf(id) === 'tabs'), ['section:tabs', 'archiveAfterHours', 'favoritesScope', 'memoryGroup', 'saveMemory', 'wakeAll']);
  assert.ok(!settingsFields({}, SAFARI).some((x) => x.id === 'saveMemory'));
  const app = (os: string) => buildViewModel({ state: smallState(), ui: { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'tabs' }, platform: { browser: 'safari', os, features: { ...SAFARI, saveMemory: os === 'mac' } } });
  assert.ok(app('mac').settingsForm!.fields.some((x) => x.id === 'saveMemory'));
  assert.ok(!app('win').settingsForm!.fields.some((x) => x.id === 'saveMemory'));
});

test('Settings › Apps (Margin.app\'s window on the Mac): hide apps from the Dock, on unless turned off; nowhere else', () => {
  const state = { ...smallState(), settings: { ...smallState().settings, theme: 'arcadia' } };
  const vm = (settings: Record<string, unknown>, features: Record<string, unknown>) => buildViewModel({ state: { ...state, settings: { ...state.settings, ...settings } }, ui: { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'apps' }, platform: { browser: 'safari', os: 'mac', features } });
  const app = vm({}, { ...SAFARI, appDock: true });
  assert.deepEqual(app.settingsTab!.categories.map((c) => c.id), ['appearance', 'tabs', 'browsing', 'keyboard', 'apps']);
  assert.equal(app.settingsTab!.current.id, 'apps');
  assert.ok(app.settingsTab!.categories.find((c) => c.id === 'apps')!.isApps);
  const f = app.settingsForm!.fields.find((x) => x.id === 'hideAppsFromDock')!;
  assert.equal(f.kind, 'toggle');
  assert.equal(f.checked, true, 'on by default');
  assert.match(f.label, /^Hide the Dock icons of apps Margin opens$/);
  assert.deepEqual(app.settingsForm!.fields.map((x) => x.id), ['hideAppsFromDock', 'quitGroup', 'appsAtQuit', 'askBeforeQuit'], 'the Apps category: it and when Margin quits (no split panes laid out)');
  assert.equal(vm({ hideAppsFromDock: false }, { ...SAFARI, appDock: true }).settingsForm!.fields.find((x) => x.id === 'hideAppsFromDock')!.checked, false);
  assert.deepEqual((saveField(f, false, {}) as { payload: { patch: unknown } }).payload.patch, { hideAppsFromDock: false });
  // When Margin quits: the apps it opened quit with it unless "Keep open"; ⌘Q asks unless turned off.
  const at = app.settingsForm!.fields.find((x) => x.id === 'appsAtQuit')!;
  assert.equal(at.kind, 'choice');
  assert.equal(at.label, 'Apps Margin opened');
  assert.deepEqual(at.options.map((o) => [o.id, o.label, o.selected]), [['quit', 'Quit with Margin', true], ['keep', 'Keep open', false]]);
  assert.equal(vm({ appsAtQuit: 'keep' }, { ...SAFARI, appDock: true }).settingsForm!.fields.find((x) => x.id === 'appsAtQuit')!.value, 'keep');
  assert.equal(vm({ appsAtQuit: 'other' }, { ...SAFARI, appDock: true }).settingsForm!.fields.find((x) => x.id === 'appsAtQuit')!.value, 'quit', 'an unknown word: the default');
  assert.deepEqual((saveField(at, 'keep', {}) as { payload: { patch: unknown } }).payload.patch, { appsAtQuit: 'keep' });
  assert.equal(saveField(at, 'quit', {}), null, 'the one chosen already: nothing to save');
  assert.equal(saveField(at, 'later', {}), null, 'not one of its options: nothing');
  const ask = app.settingsForm!.fields.find((x) => x.id === 'askBeforeQuit')!;
  assert.equal(ask.kind, 'toggle');
  assert.equal(ask.checked, true, 'asks unless turned off');
  assert.equal(vm({ askBeforeQuit: false }, { ...SAFARI, appDock: true }).settingsForm!.fields.find((x) => x.id === 'askBeforeQuit')!.checked, false);
  assert.deepEqual((saveField(ask, false, {}) as { payload: { patch: unknown } }).payload.patch, { askBeforeQuit: false });
  assert.equal(app.settingsForm!.fields.find((x) => x.id === 'quitGroup')!.label, 'When Margin quits');
  for (const id of ['quitGroup', 'appsAtQuit', 'askBeforeQuit']) assert.equal(categoryOf(id), 'apps');
  // Not offered (a browser's Settings): no Apps category, asked for it: Appearance; never a field.
  const browser = vm({}, SAFARI);
  assert.ok(!browser.settingsTab!.categories.some((c) => c.id === 'apps'));
  assert.equal(browser.settingsTab!.current.id, 'appearance');
  assert.ok(!settingsFields({}, SAFARI).some((x) => ['hideAppsFromDock', 'appsAtQuit', 'askBeforeQuit'].includes(x.id)));
  assert.equal(categoryOf('hideAppsFromDock'), 'apps');
});

test('Show toolbar: one switch, as the theme in front has it now', () => {
  const rows = (toolbar?: boolean, features: object = { pageToolbar: true, appSearch: true }) => settingsFields({}, features, { toolbar, os: 'mac' }).filter((f) => f.id === 'pageToolbar');
  assert.deepEqual([rows(false, { appSearch: true }).length, rows(false).length], [0, 1]);
  assert.deepEqual([rows()[0], rows(false)[0], rows(true)[0]].map((f) => [f.label, f.checked, f.page]), [['Show toolbar', false, 'appearance'], ['Show toolbar', false, 'appearance'], ['Show toolbar', true, 'appearance']]);
  assert.equal(saveField(rows(true)[0], false, {}), null, 'no setting for every theme: the theme\'s own (behaviors/settings.ts)');
});

// Settings › Browser (Margin.app on the Mac: decisions/2026-12-18-browser-settings.md).
const SETUP = {
  chosen: 'chrome',
  browsers: [
    { id: 'safari', name: 'Safari', short: 'Safari', installed: true },
    { id: 'chrome', name: 'Google Chrome', short: 'Chrome', installed: true, running: true, outside: true, linked: false, extension: 'off', profiles: 0, hostFile: 'missing' },
    { id: 'edge', name: 'Microsoft Edge', short: 'Edge', installed: false },
  ],
};

const browserRows = (all: SettingsField[]) => fieldsIn(all, 'browsing').filter(f => /^(webBrowser|privateBrowser|browser)/.test(f.id));

test('Settings › Browsers: setup joins browsing preferences where Margin.app offers it', () => {
  const mac = { ...SAFARI, browserChoice: true };
  assert.deepEqual(settingsCategoriesOffered({ browserChoice: true }).map((c) => c.id), ['appearance', 'tabs', 'browsing', 'keyboard']);
  assert.equal(categoryNamed('browser'), 'browsing', 'older links open the joined page');
  assert.deepEqual(browserRows(settingsFields({ browserSetup: SETUP }, SAFARI)), [], 'no feature: nothing');
  assert.deepEqual(browserRows(settingsFields({}, mac)), [], 'nothing said by the app yet: nothing');
  const all = settingsFields({ browserSetup: SETUP }, mac);
  const fields = browserRows(all);
  // What the one chosen still needs, as numbered steps with the button that does each: nothing for what's done.
  assert.deepEqual(fields.map((f) => [f.id, f.title]), [
    ['webBrowser', ''],
    ['browserGroup:chrome', ''],
    ['browserFix:chrome:register', '1. Couldn’t connect to Chrome'],
    ['browserFix:chrome:extensions', '2. Turn on Margin in Chrome'],
    ['browserFix:chrome:quit', '3. Quit Chrome once'],
  ], 'Safari needs nothing more than being there; Edge isn\'t installed and isn\'t chosen');
  const f = byId(fields);
  assert.equal(f['browserGroup:chrome'].label, 'To use Google Chrome');
  assert.equal(f.webBrowser.value, 'chrome');
  assert.deepEqual(f.webBrowser.options.map((o) => [o.id, o.label, o.selected]), [['safari', 'Safari', false], ['chrome', 'Google Chrome', true], ['edge', 'Microsoft Edge (not installed)', false]]);
  assert.match(f['browserFix:chrome:extensions'].note, /turned off\. Turn it on in Chrome’s list of extensions/);
  assert.match(f['browserFix:chrome:quit'].note, /^It’s open outside Margin\./);
  assert.deepEqual([f['browserFix:chrome:register'].label, f['browserFix:chrome:extensions'].label, f['browserFix:chrome:quit'].label], ['Connect Chrome', 'Open Chrome’s Extensions', 'Quit Chrome']);
  assert.deepEqual(f.webBrowser.options.map((o) => !!o.disabled), [false, false, true], 'one that isn\'t installed can\'t be chosen');
  // The others here: one line each, what they'd need said by its number, and shown without choosing it.
  const browser = (setup: object) => byId(browserRows(settingsFields({ browserSetup: setup }, mac)));
  const other = browser({ ...SETUP, chosen: 'safari' });
  assert.equal(other['browserNeed:safari:ready'].label, 'Safari is ready.');
  assert.deepEqual([other['browserSteps:chrome'].title, other['browserSteps:chrome'].label, browserStepsOf('browserSteps:chrome')], ['Google Chrome needs 3 steps first.', 'Show the Steps', 'chrome']);
  assert.ok(!Object.keys(other).some((id) => id.startsWith('browserFix:')), 'no step of one that isn\'t chosen');
  // Firefox's is added from a file.
  const fox = { chosen: 'firefox', browsers: [{ id: 'firefox', name: 'Firefox', installed: true, running: false, outside: false, linked: false, extension: 'missing', hostFile: 'ok', fromFile: true }] };
  assert.match(browser(fox)['browserFix:firefox:extensions'].note, /Install Add-on From File/);
  assert.equal(browser(fox)['browserFix:firefox:extensions'].title, 'Add Margin to Firefox', 'one step: no number');
  // Linked: it's added, though none of its usual profiles say so (one kept in a folder of its own).
  const own = { ...fox, browsers: [{ ...fox.browsers[0], running: true, linked: true }] };
  assert.equal(browser(own)['browserNeed:firefox:ready'].label, 'Firefox is ready.');
  // Everything met: one line, no buttons.
  const ready = { chosen: 'chrome', browsers: [{ ...SETUP.browsers[1], outside: false, linked: true, extension: 'on', profiles: 1, hostFile: 'ok' }] };
  assert.deepEqual(Object.keys(browser(ready)), ['webBrowser', 'browserNeed:chrome:ready']);
  assert.ok(browser(ready)['browserNeed:chrome:ready'].isReady);
  // Open and not connected, with nothing else missing: said by itself.
  const waits = { chosen: 'chrome', browsers: [{ ...ready.browsers[0], linked: false }] };
  assert.match(browser(waits)['browserNeed:chrome:linked'].label, /^Wait for Chrome\. It’s open but hasn’t connected/);
  // What a button asks; anything else isn't one.
  assert.deepEqual(browserFixOf('browserFix:chrome:extensions'), { browser: 'chrome', action: 'extensions' });
  for (const its of ['compact', 'newTabs']) assert.deepEqual(browserFixOf('browserFix:safari:' + its), { browser: 'safari', action: its });
  for (const bad of ['browserFix:chrome:rm', 'browserFix::quit', 'browserFix:Chrome:quit', 'wakeAll']) assert.equal(browserFixOf(bad), null, bad);
  // Safari's extension turned off there is said here too, with the way to turn it on (until 2026-12-28 only "Safari is installed").
  const off = { chosen: 'safari', browsers: [{ id: 'safari', name: 'Safari', installed: true, running: true, outside: false, linked: false, extension: 'off' }] };
  const its = browserRows(settingsFields({ browserSetup: off }, mac));
  assert.equal(byId(its)['browserFix:safari:extensions'].title, 'Turn on Margin in Safari');
  assert.deepEqual(its.filter((x) => x.isButton).map((x) => x.id), ['browserFix:safari:extensions']);
  // A table: each need says whether it applies, from what the browser said.
  assert.deepEqual(BROWSER_NEEDS.map((n) => n.id), ['installed', 'hostFile', 'extension', 'sites', 'outside', 'linked']);
});

test('Settings › Browser: another browser\'s steps, asked for by a page\'s card or its line, are shown with pages still opening in the one chosen', () => {
  const rows = (browser: string | null, setup = SETUP) => browserRows(settingsFields({ browserSetup: { ...setup, chosen: 'safari' } }, { ...SAFARI, browserChoice: true }, { browser }));
  assert.deepEqual(rows('chrome').map((f) => f.id), ['webBrowser', 'browserGroup:chrome', 'browserFix:chrome:register', 'browserFix:chrome:extensions', 'browserFix:chrome:quit', 'browserGroup:safari', 'browserNeed:safari:ready']);
  assert.equal(rows('chrome')[0].value, 'safari', 'the choice as it was');
  assert.deepEqual(rows('safari').map((f) => f.id), rows(null).map((f) => f.id), 'the one chosen: as ever');
  assert.deepEqual(rows('vivaldi').map((f) => f.id), rows(null).map((f) => f.id), 'none Margin knows: nothing more');
  for (const bad of ['browserSteps:', 'browserSteps:Chrome', 'browserFix:chrome:quit']) assert.equal(browserStepsOf(bad), null, bad);
});

test('Settings › Browser: a browser just chosen says what it still needs, and that it\'s done only once nothing is left', () => {
  const said = (setup: object, browser: string) => byId(settingsFields({ browserSetup: setup }, { ...SAFARI, browserChoice: true }, { status: { webBrowser: { text: '', browser } } })).webBrowser.status;
  assert.equal(said(SETUP, 'chrome'), 'Google Chrome needs 3 steps first, below.');
  // (Said at once, before Margin.app says the choice is made.)
  assert.equal(said({ ...SETUP, chosen: 'safari' }, 'chrome'), 'Google Chrome needs 3 steps first, below.');
  const ready = { chosen: 'chrome', browsers: [SETUP.browsers[0], { ...SETUP.browsers[1], outside: false, linked: true, extension: 'on', hostFile: 'ok' }] };
  assert.match(said(ready, 'chrome'), /^Done: new tabs in every space open in it\./);
  assert.match(said({ ...ready, access: 'accessibility' }, 'chrome'), /^One thing is left: let Margin show your apps and pages/);
  assert.equal(said(SETUP, ''), '', 'none just chosen: nothing said');
});

test('Settings › Keyboard: Delete turns off any shortcut and each group names its keys', () => {
  const f = byId(fieldsIn(settingsFields({}, SAFARI), 'keyboard'));
  assert.match(f.shortcutsHelp.label, /Delete turns it off/);
  assert.equal(f.appShortcuts.label, 'Tabs, spaces, split views and more', 'what\'s under it');
  assert.match(shortcutTaken('nextTab', 'Meta+KeyT', {}, MAC_KEYS)!, /New tab \(the command bar\)/, 'by the name it has everywhere');
});

test('Settings › Tabs: only addresses are kept of the sites typed, and what wasn\'t one is said', () => {
  const list = byId(settingsFields({}, SAFARI, { browsers: BROWSERS })).neverSleepSites;
  const kept = (typed: string, had: string[] = []) => (saveField(list, typed, { neverSleepSites: had }) as Saved).payload.patch.neverSleepSites;
  assert.deepEqual(kept('not a site\nmail.example.com'), ['mail.example.com'], 'not three sites called not, a and site');
  assert.equal(sitesSaid('not a site\nmail.example.com', {})!.text, 'Left out “not a site”: that isn’t a website’s address, such as mail.example.com.');
  assert.deepEqual(kept('one.example two.example, three.example'), ['one.example', 'two.example', 'three.example'], 'several on a line');
  assert.equal(sitesSaid('one.example two.example, three.example', {}), null, 'all kept: nothing to say');
  assert.deepEqual(kept('localhost:3000'), ['localhost']);
  assert.deepEqual(sitesSaid('localhost:3000', {}), { text: 'Kept localhost without its port: a site counts whatever its port.', error: false });
  assert.deepEqual(kept('http://wiki/start\nwiki'), ['wiki'], 'a name without a dot, as a whole address');
  assert.deepEqual(kept('wiki', ['wiki']), ['wiki'], '…and once it\'s there it stays');
});

test('looking for what a space\'s theme or its colors are called finds the Theme row, which says where each is', () => {
  const all = settingsFields({ theme: 'arcadia' }, SAFARI, { spaceTheme: 'arcadia' });
  for (const typed of ['text size', 'corners', 'accent', 'width', 'row height', 'background', 'picture', 'colour']) {
    assert.ok(searchFields(all, typed, settingsCategoriesOffered(SAFARI)).some((f) => f.id === 'themeStore'), typed);
  }
  assert.match(byId(all).themeStore.status, /text size, corners.*colors and picture.*right-click the space.*Edit Theme Color/);
});

test('Settings › Browser is where Margin is set up: its own permission first, with the way to it while it is missing', () => {
  const mac = { ...SAFARI, browserChoice: true };
  const rows = (access: unknown, browsers: object[] = SETUP.browsers) => browserRows(settingsFields({ browserSetup: { ...SETUP, browsers, access } }, mac));
  assert.equal(rows('on')[0].id, 'webBrowser', 'given: nothing to do, nothing said');
  // (Where macOS keeps it differs by its version.)
  for (const [access, where] of [['accessibility', /turn on Margin/], ['protection', /every app/]] as const) {
    const [fix, choice] = rows(access);
    assert.deepEqual([fix.id, fix.kind, fix.title, fix.label, choice.id], ['browserFix:margin:access', 'button', 'Let Margin show your apps and pages', 'Open System Settings', 'webBrowser']);
    assert.match(fix.note, /^macOS asks for your permission first/);
    assert.match(fix.note, where);
    assert.deepEqual(browserFixOf(fix.id), { browser: 'margin', action: 'access' });
  }
  assert.equal(rows('off')[0].title, 'Let Margin place windows');
  assert.match(rows('off')[0].note, /inside its own window/);
  assert.match(rows('some')[0].note, /only some apps/);
  assert.equal(rows('again')[0].label, 'Open Margin Again');
  assert.equal(rows('granted')[0].id, 'webBrowser', 'no word it knows: nothing said');
  // Safari's: whether Margin in it may run on every website, once it has said.
  const safari = (sites: unknown) => byId(browserRows(settingsFields({ browserSetup: { chosen: 'safari', browsers: [{ ...SETUP.browsers[0], sites }], access: 'on' } }, mac)));
  assert.equal(safari(undefined)['browserNeed:safari:ready'].label, 'Safari is ready.');
  assert.equal(safari(true)['browserNeed:safari:ready'].label, 'Safari is ready.');
  assert.equal(safari(false)['browserFix:safari:extensions'].title, 'Allow Margin on every website');
  assert.match(safari(false)['browserFix:safari:extensions'].note, /then Edit Websites, and allow it on every website/);
});

test('Settings › Browser: only an installed browser is chosen; what Margin.app says is checked, never trusted as it came', () => {
  const mac = { ...SAFARI, browserChoice: true };
  const choice = byId(settingsFields({ browserSetup: SETUP }, mac)).webBrowser;
  assert.deepEqual((saveField(choice, 'safari', { browserSetup: SETUP }) as Saved).payload.patch, { webBrowser: 'safari' });
  assert.equal(saveField(choice, 'edge', { browserSetup: SETUP }), null, 'not installed');
  assert.equal(saveField(choice, 'chrome', { browserSetup: SETUP }), null, 'the one chosen already');
  assert.equal(saveField(choice, 'vivaldi', { browserSetup: SETUP }), null, 'not one Margin hosts');
  assert.equal(categoryOf('webBrowser'), 'browsing');
  // Its facts: only the kinds they should have; ids Margin's own, each once.
  const list = browserList({ browsers: [
    { id: 'chrome', name: 'Google Chrome', installed: true, extension: 'maybe', hostFile: 'ok', outside: 'yes', profiles: -1 },
    { id: 'chrome', name: 'again', installed: true },
    { id: '<b>', name: 'x', installed: true },
    null, 'edge',
  ] });
  assert.deepEqual(list, [{ id: 'chrome', name: 'Google Chrome', installed: true, hostFile: 'ok' }]);
  assert.deepEqual(browserList(null), []);
  // A chosen browser it doesn't name: the first it names.
  assert.equal(byId(settingsFields({ browserSetup: { ...SETUP, chosen: 'opera' } }, mac)).webBrowser.value, 'safari');
});

test('Settings: a shortcut is refused by name when Margin\'s menu has it, or when it would only be typing', () => {
  const taken = (id: string, combo: string) => shortcutTaken(id, combo, {}, MAC_KEYS);
  for (const [combo, name] of [['Meta+KeyC', 'Copy'], ['Meta+KeyV', 'Paste'], ['Meta+KeyN', 'New Window'], ['Meta+KeyW', 'Close Tab'], ['Meta+KeyQ', 'Quit'], ['Meta+Comma', 'Settings'], ['Meta+KeyR', 'Reload Page'], ['Meta+BracketLeft', 'Back'], ['Meta+BracketRight', 'Forward']]) {
    assert.match(taken('nextTab', combo) ?? '', new RegExp(`already used for “${name}`), combo);
  }
  for (const id of ['sidebarShortcut', 'nextTab']) assert.equal(taken(id, 'Ctrl+Meta+KeyS'), null, `nothing has ⌃⌘S any more: ${id}`);
  const wrong = (id: string, combo: string, mac = true) => shortcutWrong(id, combo, {}, { shortcuts: MAC_KEYS }, mac);
  assert.equal(wrong('togglePin', 'Shift+KeyA'), 'Add ⌘, ⌥ or ⌃ to that key.');
  assert.equal(wrong('togglePin', 'Shift+KeyA', false), 'Add Ctrl or Alt to that key.');
  assert.match(wrong('spaceDigits', 'Alt+Meta+KeyP')!, /takes a digit/);
  assert.match(wrong('paneFocus', 'Alt+Meta+KeyP')!, /takes an arrow key/);
  assert.equal(wrong('togglePin', 'Alt+Meta+KeyP'), null);
  // One saved before the rule: shown and kept as the app holds it, its default.
  const f = byId(settingsFields({ appKeys: { togglePin: 'Shift+KeyA' }, sidebarShortcut: 'Shift+KeyS' }, SAFARI));
  assert.deepEqual([f.togglePin.value, f.sidebarShortcut.value], ['⌘D', '⌥S']);
  assert.equal(saveField(f.togglePin, 'Shift+KeyA', {}), null);
  assert.equal(saveField(f.nextTab, 'Shift+KeyA', {}), null);
});

test('Settings: Reset Shortcuts and a link rule removed can be undone', () => {
  const settings = { sidebarShortcut: 'Alt+KeyD', appKeys: { togglePin: '' } };
  const undo = undoOf('resetShortcuts', settings, [])!;
  assert.deepEqual(undo, { shortcuts: { sidebarShortcut: 'Alt+KeyD', shortcuts: null, appKeys: { togglePin: '' } } }, 'as saved; null: it wasn\'t');
  const after = byId(settingsFields({}, SAFARI, { undo })).resetShortcuts;
  assert.deepEqual([after.label, after.disabled], ['Undo Reset', false]);
  assert.deepEqual((runField(after, MAC_KEYS, undo) as Saved).payload.patch, undo.shortcuts);
  // A rule: gone at once, a row in its place that brings it back where it was.
  const rules = [{ id: 'r1', pattern: 'a.example', spaceId: 'home', enabled: true, order: 0 }, { id: 'r2', pattern: 'b.example', spaceId: 'home', enabled: false, order: 1 }, { id: 'r3', pattern: 'c.example', spaceId: 'home', order: 2 }];
  const spaces = [{ id: 'home', name: 'Home', emoji: '🏠' }];
  const removed = undoOf('removeLinkRule:r2', {}, rules)!;
  assert.deepEqual(removed, { rule: { pattern: 'b.example', spaceId: 'home', enabled: false, at: 1 } });
  const form = settingsFields({}, SAFARI, { airTraffic: { rules: rules.filter((r) => r.id !== 'r2'), spaces }, undo: removed });
  assert.deepEqual(fieldsIn(form, 'browsing').map((f) => f.id).filter((id) => /Rule/.test(id)), ['linkRules', 'linkRule:r1', 'removeLinkRule:r1', 'undoLinkRule', 'linkRule:r3', 'removeLinkRule:r3']);
  const back = byId(form).undoLinkRule;
  assert.deepEqual([back.title, back.label], ['Removed the rule for b.example', 'Undo']);
  assert.deepEqual(runField(back, null, removed), { type: 'addAirTrafficRule', payload: { pattern: 'b.example', spaceId: 'home', enabled: false, at: 1 } });
  assert.equal(runField(back, null, null), null, 'nothing kept: nothing');
  assert.equal(undoOf('removeLinkRule:gone', {}, rules), null);
});

test('Settings: the search finds a setting by its words, or by another name for it, in every category', () => {
  const offered = settingsCategoriesOffered({ appDock: true });
  const all = settingsFields({ theme: 'arcadia' }, { ...SAFARI, appDock: true, defaultBrowser: true, history: true });
  const found = (q: string) => searchFields(all, q, offered).map((f) => f.isGroup ? `[${f.label}]` : f.id);
  assert.deepEqual(found('dock'), ['[Apps & Startup]', 'hideAppsFromDock'], 'by its name: not every row whose words mention the Dock');
  assert.deepEqual(found('from the menu or the dock'), ['[Apps & Startup › When Margin quits]', 'askBeforeQuit'], 'by what it does, where none is called that');
  assert.equal(found('shortcut').filter((id) => !id.startsWith('[')).length, 18, 'every shortcut, the line on how, and the reset');
  assert.deepEqual(found('DEFAULT browser'), ['[Browsers › Links]', 'defaultBrowser']);
  assert.deepEqual(found('dark mode'), ['[Appearance]', 'theme'], 'what other people call it');
  assert.deepEqual(found('safari’s new'), found('safaris new'), 'an apostrophe or none');
  assert.ok(found('sidebar').includes('sidebarShortcut') && found('sidebar').includes('sidebarSide'), 'across the categories');
  assert.deepEqual([found(''), found('   '), found('zzz')], [[], [], []]);
  assert.ok(!found('undefined').length && !found('null').length);
  // The page: what's found in place of a category, said by its number; none selected meanwhile.
  const state = { ...smallState(), settings: { ...smallState().settings, theme: 'arcadia' } };
  const vm = (settingsSearch: string) => buildViewModel({ state, ui: { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'tabs', settingsSearch }, platform: { browser: 'safari', os: 'mac', features: { ...SAFARI, appDock: true } } });
  const page = vm('dock');
  assert.deepEqual([page.settingsTab!.searching, page.settingsTab!.current.id, page.settingsTab!.categories.some((c) => c.selected)], [true, 'search', false]);
  assert.match(page.settingsTab!.current.help, /^1 setting found\.$/);
  assert.match(vm('sidebar').settingsTab!.current.help, /^\d+ settings found\.$/);
  assert.match(vm('zzz').settingsTab!.current.help, /^No settings match “zzz”\.$/);
  assert.deepEqual([vm(' ').settingsTab!.searching, vm(' ').settingsTab!.current.id], [false, 'tabs']);
});

test('Settings: the rows as cards, every field under the heading before it', () => {
  const all = settingsFields({ theme: 'arcadia' }, { ...SAFARI, spaceTransitions: true });
  const cards = groupsOf(fieldsIn(all, 'appearance'));
  assert.deepEqual(cards.map((g) => [g.id, g.hasLabel, g.fields.length > 0]), [['first', false, true], ['motionGroup', true, true]]);
  assert.deepEqual(cards.flatMap((g) => g.fields.map((f) => f.id)), fieldsIn(all, 'appearance').filter((f) => !f.isGroup).map((f) => f.id));
  assert.ok(byId(all).previewTransition.joined, 'Preview belongs to the transition above it');
  // One line under a name: what happened, else what it does.
  const noted = byId(settingsFields({}, SAFARI, { status: { instantHighlights: { text: 'Couldn’t save it.', error: true } } })).instantHighlights;
  assert.deepEqual([noted.note, noted.hasNote, noted.error], ['Couldn’t save it.', true, true]);
});
