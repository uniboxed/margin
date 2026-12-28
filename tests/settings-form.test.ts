// The launcher's Settings form (app/shared/ui/settings-form.ts): every setting
// of the form before Margin 2 (themes/arcadia/newtab.js), less keep-ready,
// the warm-up and the switch log; what each field saves, checked; the inputs
// the sanitizer allows for it; the view model and the action that run it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settingsFields, saveField, runField, shortcutTaken, wokeText, SHORTCUT_HELP, SETTINGS_CATEGORIES, SETTINGS_CATEGORY_IDS, categoryOf, categoryNamed, fieldsIn, browserFixOf, browserList, BROWSER_NEEDS, type SettingsField } from '../app/shared/ui/settings-form.ts';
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
const CHROME = { sleepTabs: false, blockGestures: false, newTabHint: false, search: 'browser', shortcuts: MAC_KEYS };
// A setting saved (each valid value the tests give saves one).
type Saved = { type: 'updateSettings', payload: { patch: Record<string, any> } };
const byId = (fields: SettingsField[]) => Object.fromEntries(fields.map((f) => [f.id, f]));

test('Settings covers today\'s form: theme, search engine, archive, sleep, never-sleep sites, gestures, frame, the ⌘T hint, shortcuts; Wake all where sleeping tabs are discarded', () => {
  const fields = settingsFields({ theme: 'arcadia', archiveAfterHours: 12, sleepAfterHours: 4, neverSleepSites: ['mail.example.com'] }, SAFARI);
  assert.deepEqual(fields.map((f) => `${f.id}:${f.kind}`), [
    'theme:choice', 'sidebarSide:choice', 'instantHighlights:toggle', 'pickerFeedback:choice', 'engine:info', 'favoritesScope:choice', 'archiveAfterHours:number', 'sleepAfterHours:number', 'neverSleepSites:list',
    'blockGestures:toggle', 'swipeNavigation:toggle', 'pullToRefresh:toggle', 'frameWhenHidden:toggle', 'autoPeekPins:toggle', 'newTabHint:toggle',
    'shortcuts:group', 'sidebarShortcut:shortcut', 'nextTab:shortcut', 'prevTab:shortcut', 'nextSpace:shortcut', 'prevSpace:shortcut',
    'appShortcuts:group', 'focusAddress:shortcut', 'copyUrl:shortcut', 'togglePin:shortcut', 'reopenArchived:shortcut', 'littleArc:shortcut', 'addSplit:shortcut', 'spaceDigits:shortcut', 'itemDigits:shortcut', 'paneFocus:shortcut', 'paneMove:shortcut', 'resetShortcuts:button',
  ]);
  const f = byId(fields);
  assert.deepEqual(f.theme.options.map((o) => [o.id, o.label, o.selected]), Object.entries(PACKAGE_THEME_NAMES).map(([id, name], i) => [id, name, i === 0]));
  assert.equal(f.neverSleepSites.value, 'mail.example.com');
  assert.equal(f.archiveAfterHours.value, '12');
  assert.equal(f.engine.label, 'Searches use Google.', 'over a browser with no engine stored: Safari’s default');
  assert.equal(f.resetShortcuts.status, SHORTCUT_HELP);
  assert.ok(f.blockGestures.isToggle && f.theme.isChoice && f.neverSleepSites.isList && f.nextTab.isShortcut && f.shortcuts.isGroup);
  // Safari closes a sleeping tab (each opens as it's clicked): nothing to wake.
  assert.ok(!('wakeAll' in f));
  // A space shown (each has a theme of its own): the theme store's button, saying which it has; no list, and no imports
  // here (the store's). Without one, the profile's list, as before.
  const spaced = byId(settingsFields({ theme: 'arcadia' }, { ...SAFARI, importThemes: true }, { spaceTheme: 'pixel' }));
  assert.deepEqual([spaced.themeStore.isButton, spaced.themeStore.label, spaced.themeStore.status], [true, 'Change Theme…', 'This space uses 8-Bit.']);
  assert.ok(!('theme' in spaced) && !('themeImport' in spaced));
  assert.deepEqual([f.theme.label, f.theme.help, 'themeStore' in f], ['Theme', '', false], 'no space: the profile\'s, as before');
  assert.equal(byId(settingsFields({ theme: 'arcadia' }, SAFARI, { spaceTheme: 'gone' })).themeStore.status, 'This space uses Arcadia.', 'one not there: Arcadia');
  const discards = byId(settingsFields({}, DISCARDS));
  assert.ok(discards.wakeAll?.isButton, 'Wake all where they\'re discarded');
  // Gone from the form: keep-ready, the warm-up, the switch log.
  for (const id of ['keepLeftTabReadyMinutes', 'warmUpTabs', 'switchLog']) assert.ok(!(id in f), id);
  // Chrome: no sleeping tabs, gestures or ⌘T hint; and no full-screen pair any more (Margin full screen and "only in
  // full screen" went with the hosted design: decisions/2026-12-18-chromium-old-fullscreen-removed.md).
  const chrome = byId(settingsFields({}, CHROME));
  for (const id of ['marginFullscreenAuto', 'fullscreenOnly']) assert.ok(!(id in chrome), id);
  for (const id of ['sleepAfterHours', 'neverSleepSites', 'wakeAll', 'blockGestures', 'newTabHint']) assert.ok(!(id in chrome), id);
  assert.match(chrome.engine.label, /Chrome’s search engine/);
  // Gestures off: swipe and pull can't be changed.
  const off = byId(settingsFields({ blockGestures: false }, SAFARI));
  assert.equal(off.swipeNavigation.disabled, true);
  assert.equal(off.pullToRefresh.disabled, true);
  // A shortcut being recorded shows empty.
  assert.equal(byId(settingsFields({}, SAFARI, { recording: 'nextTab' })).nextTab.value, '');
});

test('Settings: what a field saves is checked against the field, never taken from the theme', () => {
  const f = byId(settingsFields({ theme: 'arcadia', shortcuts: {} }, SAFARI));
  assert.deepEqual(saveField(f.archiveAfterHours, '24', {}), { type: 'updateSettings', payload: { patch: { archiveAfterHours: 24 } } });
  assert.deepEqual((saveField(f.archiveAfterHours, '9999', {}) as Saved).payload.patch, { archiveAfterHours: 720 }, 'clamped');
  assert.deepEqual((saveField(f.archiveAfterHours, '2.6', {}) as Saved).payload.patch, { archiveAfterHours: 3 }, 'whole hours');
  assert.deepEqual((saveField(f.sleepAfterHours, '0.5', {}) as Saved).payload.patch, { sleepAfterHours: 0.5 }, 'any step');
  for (const bad of ['-1', '', 'x', 'Infinity']) assert.equal(saveField(f.archiveAfterHours, bad, {}), null, bad);
  assert.deepEqual((saveField(f.blockGestures, false, {}) as Saved).payload.patch, { blockGestures: false });
  assert.equal(saveField(f.blockGestures, 'false', {}), null, 'a toggle takes a boolean');
  assert.deepEqual((saveField(f.theme, 'pixel', {}) as Saved).payload.patch, { theme: 'pixel' });
  assert.equal(saveField(f.theme, 'evil', {}), null, 'only a listed theme');
  assert.equal(saveField(f.theme, 'arcadia', {}), null, 'the one already chosen: nothing');
  assert.deepEqual((saveField(f.neverSleepSites, 'https://Mail.Example.com/x\nnews.test, bad host!', {}) as Saved).payload.patch, { neverSleepSites: ['mail.example.com', 'news.test', 'bad'] });
  assert.deepEqual((saveField(f.sidebarShortcut, 'Alt+KeyD', {}) as Saved).payload.patch, { sidebarShortcut: 'Alt+KeyD' });
  const nav = (saveField(f.nextTab, 'Ctrl+Alt+KeyN', { shortcuts: {} }) as Saved).payload.patch.shortcuts;
  assert.equal(nav.nextTab, 'Ctrl+Alt+KeyN');
  assert.ok(['prevTab', 'nextSpace', 'prevSpace'].every((k) => typeof nav[k] === 'string'), 'the others kept');
  assert.equal(saveField(f.nextTab, 'nonsense', {}), null);
  assert.equal(saveField(f.engine, 'x', {}), null, 'a paragraph saves nothing');
  const disabled = byId(settingsFields({ blockGestures: false }, SAFARI)).swipeNavigation;
  assert.equal(saveField(disabled, true, {}), null, 'a disabled field saves nothing');
  assert.match(shortcutTaken('nextTab', 'Alt+KeyS', {}, MAC_KEYS)!, /already used for “Show or hide the sidebar”/);
  assert.equal(shortcutTaken('sidebarShortcut', 'Alt+KeyS', {}, MAC_KEYS), null, 'its own');
  assert.match(shortcutTaken('nextTab', 'Meta+KeyT', {}, MAC_KEYS)!, /New tab/);
  assert.deepEqual(runField(byId(settingsFields({}, DISCARDS)).wakeAll), { type: 'wakeSleeping', payload: {} });
  assert.equal((runField(f.resetShortcuts, MAC_KEYS) as Saved).payload.patch.sidebarShortcut, 'Alt+KeyS');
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
  // (Every page as the person keeps the sidebar, Margin's own too: Tirth, 2026-11-25, every tab can hide it.)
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

test('the Settings page\'s categories (Tirth, 2026-11-20): Appearance, Tabs, Browsing, Keyboard; every field in one, in the form\'s order', () => {
  assert.deepEqual(SETTINGS_CATEGORIES.map((c) => c.id), [...SETTINGS_CATEGORY_IDS], 'the action\'s ids (ui/actions.ts) are the categories\'');
  assert.deepEqual(SETTINGS_CATEGORIES.map((c) => c.label), ['Appearance', 'Tabs', 'Browsing', 'Apps', 'Browser', 'Smart Intelligence', 'Keyboard'], 'Apps, Browser and Smart Intelligence only where Margin.app offers them: the view model leaves them out elsewhere');
  const theme = { id: 'arcadia', name: 'Arcadia', settings: { sidebarWidth: { type: 'number', label: 'Sidebar width', default: 260, min: 160, max: 500 } } };
  const all = settingsFields({ theme: 'arcadia' }, { ...DISCARDS, importThemes: true, userThemes: [{ id: 'mine', name: 'Mine', version: '1.0.0' }] }, { theme });
  const ids = (category: Parameters<typeof fieldsIn>[1]) => fieldsIn(all, category).map((f) => f.id);
  assert.deepEqual(ids('appearance'), ['theme', 'themeImport', 'themeImportAbout', 'themeLink', 'themeLinkAbout', 'userTheme:mine', 'removeTheme:mine', 'sidebarSide', 'instantHighlights', 'pickerFeedback'], 'no sidebar width (its edge sets it), and no group for a theme with nothing else');
  // A theme loaded unpacked (docs/THEME-STORE.md §1): said so, with Unlink before Remove.
  const linked = settingsFields({ theme: 'arcadia' }, { ...DISCARDS, importThemes: true, userThemes: [{ id: 'mine', name: 'Mine', version: '1.0.0', linked: true }] }, { theme });
  const appearance = fieldsIn(linked, 'appearance');
  assert.deepEqual(appearance.map((f) => f.id).filter((id) => /Theme|theme(Import|Link)/.test(id)), ['themeImport', 'themeImportAbout', 'themeLink', 'themeLinkAbout', 'userTheme:mine', 'unlinkTheme:mine', 'removeTheme:mine']);
  assert.match(appearance.find((f) => f.id === 'userTheme:mine')!.label, / · linked to its folder$/);
  assert.equal(appearance.find((f) => f.id === 'unlinkTheme:mine')!.label, 'Unlink “Mine”');
  assert.deepEqual(ids('tabs'), ['favoritesScope', 'archiveAfterHours', 'sleepAfterHours', 'neverSleepSites', 'wakeAll']);
  assert.deepEqual(ids('browsing'), ['engine', 'blockGestures', 'swipeNavigation', 'pullToRefresh', 'frameWhenHidden', 'autoPeekPins', 'newTabHint']);
  assert.deepEqual(ids('keyboard'), ['sidebarShortcut', 'nextTab', 'prevTab', 'nextSpace', 'prevSpace', 'appShortcuts', 'focusAddress', 'copyUrl', 'togglePin', 'reopenArchived', 'littleArc', 'addSplit', 'spaceDigits', 'itemDigits', 'paneFocus', 'paneMove', 'resetShortcuts'], 'its own heading goes: the page says Keyboard');
  const shown = new Set(SETTINGS_CATEGORY_IDS.flatMap((c) => fieldsIn(all, c as any).map((f) => f.id)));
  assert.deepEqual(all.map((f) => f.id).filter((id) => !shown.has(id)), ['shortcuts'], 'no field lost');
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
  assert.match(mac.options[0].label, /haptics on a trackpad/);
  assert.match(mac.help, /Force Touch trackpad/);
  assert.equal(categoryOf('pickerFeedback'), 'appearance');
  const elsewhere = byId(settingsFields({ pickerFeedback: 'haptics' }, SAFARI)).pickerFeedback;
  assert.deepEqual(elsewhere.options.map((o) => o.id), ['auto', 'sound', 'off'], 'no haptics where none play');
  assert.deepEqual([elsewhere.value, elsewhere.options[0].label], ['auto', 'Automatic: a click'], 'haptics saved, none here: Automatic');
  for (const bad of [undefined, 'loud', 3, null]) assert.equal(byId(settingsFields({ pickerFeedback: bad }, SAFARI)).pickerFeedback.value, 'auto', String(bad));
  const saved = saveField(mac, 'off', { pickerFeedback: 'haptics' }) as Saved;
  assert.deepEqual(saved.payload.patch, { pickerFeedback: 'off' });
  assert.equal(saveField(elsewhere, 'haptics', {}), null, 'not offered: not saved');
  assert.equal(saveField(mac, 'haptics', {}), null, 'the one chosen already: nothing to save');
  assert.deepEqual((saveField(elsewhere, 'sound', {}) as Saved).payload.patch, { pickerFeedback: 'sound' });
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
  assert.deepEqual(page.settingsForm!.fields.map((f) => f.id), ['theme', 'sidebarSide', 'instantHighlights', 'pickerFeedback']);
  const keys = vm({ launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'keyboard' });
  assert.equal(keys.settingsTab!.current.label, 'Keyboard');
  assert.ok(keys.settingsTab!.categories.find((c) => c.id === 'keyboard')!.isKeyboard);
  assert.ok(keys.settingsForm!.fields.every((f) => f.isShortcut || f.id === 'resetShortcuts' || f.id === 'appShortcuts'));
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
  // Taken: a numbered key's nine combinations count.
  assert.match(shortcutTaken('togglePin', 'Meta+Digit3', {}, MAC_KEYS)!, /already used for “Go to favorite, pin or tab 1–9”/);
  assert.equal(shortcutTaken('itemDigits', 'Meta+Digit4', {}, MAC_KEYS), null, 'its own');
  assert.match(shortcutTaken('spaceDigits', 'Meta+Digit2', {}, MAC_KEYS)!, /favorite, pin or tab/);
  assert.match(shortcutTaken('copyUrl', 'Alt+KeyS', {}, MAC_KEYS)!, /sidebar/);
  // Reset: their defaults too.
  assert.equal((runField(f.resetShortcuts, MAC_KEYS) as Saved).payload.patch.appKeys.togglePin, 'Meta+KeyD');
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
  assert.match(f({})!.help!, /macOS asks you to confirm\. Turned off, Safari opens them again\./);
  // Windows' own window: Windows' setting, its page in Settings (only the person chooses there).
  const win = settingsFields({ defaultBrowser: true }, { ...SAFARI, defaultBrowser: true }, { os: 'win' }).find((x) => x.id === 'defaultBrowser')!;
  assert.equal(win.checked, true, 'Windows says Margin is the default');
  assert.match(win.help!, /Margin opens Windows Settings › Default apps, where you choose Set default\. To turn it off, choose another browser in Windows Settings › Default apps\./);
  assert.doesNotMatch(win.help!, /macOS|Safari/);
});

test('Settings › Browsing (Margin.app on the Mac): links from other apps in a quick window, on unless turned off; nowhere else', () => {
  const f = (settings: Record<string, unknown>) => settingsFields(settings, { ...SAFARI, defaultBrowser: true, quickWindows: true }).find((x) => x.id === 'quickWindows');
  assert.equal(f({})!.kind, 'toggle');
  assert.equal(f({})!.checked, true, 'not said: on');
  assert.equal(f({ quickWindows: false })!.checked, false);
  assert.match(f({})!.label, /Open links from other apps in a quick window/);
  assert.match(f({})!.help!, /^In a space that uses Safari, a link .* opens in a small window/);
  assert.match(f({})!.help!, /In other spaces, or turned off, it opens in Margin’s window\./);
  // With no space of Safari's it does nothing: there still, greyed, and it says why.
  const among = (browsers: (string | undefined)[]) => settingsFields({}, { ...SAFARI, quickWindows: true }, { airTraffic: { spaces: browsers.map((browser) => ({ browser })) } }).find((x) => x.id === 'quickWindows')!;
  assert.deepEqual([among(['chrome', 'safari']).disabled, among(['chrome', undefined]).disabled, among(['chrome', 'firefox']).disabled], [false, false, true]);
  assert.match(among(['chrome']).help, /^Quick windows are for spaces that use Safari, and none of yours does\./);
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
  assert.match(on.label, /^Use less memory for Margin’s sidebar and pages$/);
  assert.match(on.help, /about half the memory, a little slower when they change\. Applies the next time Margin opens\.$/);
  assert.equal(f({}).checked, true, 'unsaid by the app (a test\'s): the setting as it is');
  assert.deepEqual((saveField(on, false, {}) as { payload: { patch: unknown } }).payload.patch, { saveMemory: false });
  // Turned off (the JIT on) while this start has it on, and the other way: said for the next start.
  const turnedOff = f({ saveMemory: false, pageJIT: 'off' });
  assert.ok(!turnedOff.checked && /goes back to the usual amount from its next start\.$/.test(turnedOff.help), turnedOff.help);
  const turnedOn = f({ saveMemory: true, pageJIT: 'on' });
  assert.ok(turnedOn.checked && /uses less memory from its next start\.$/.test(turnedOn.help), turnedOn.help);
  assert.ok(!/next start/.test(f({ saveMemory: false, pageJIT: 'on' }).help), 'off and off: nothing pending');
  assert.deepEqual((saveField(turnedOff, true, {}) as { payload: { patch: unknown } }).payload.patch, { saveMemory: true });
  // The app couldn't (no switch on this macOS), or its pages stopped with it: off and can't be turned on, said why.
  const none = f({ pageJIT: 'unavailable' });
  assert.ok(none.disabled && !none.checked && /Not available on this version of macOS/.test(none.help), none.help);
  const failed = f({ saveMemory: true, pageJIT: 'failed' });
  assert.ok(failed.disabled && !failed.checked && /stopped with it on this version of macOS\. Margin tries it again after macOS is updated\./.test(failed.help), failed.help);
  assert.equal(saveField(failed, true, {}), null, 'a disabled field saves nothing');
  // In Tabs, after the sleep fields; never where the app doesn't run its own pages (a browser's Settings, Windows).
  assert.equal(categoryOf('saveMemory'), 'tabs');
  assert.deepEqual(settingsFields({}, { ...DISCARDS, saveMemory: true }).map((x) => x.id).filter((id) => categoryOf(id) === 'tabs'), ['favoritesScope', 'archiveAfterHours', 'sleepAfterHours', 'neverSleepSites', 'wakeAll', 'saveMemory']);
  assert.ok(!settingsFields({}, SAFARI).some((x) => x.id === 'saveMemory'));
  const app = (os: string) => buildViewModel({ state: smallState(), ui: { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'tabs' }, platform: { browser: 'safari', os, features: { ...SAFARI, saveMemory: os === 'mac' } } });
  assert.ok(app('mac').settingsForm!.fields.some((x) => x.id === 'saveMemory'));
  assert.ok(!app('win').settingsForm!.fields.some((x) => x.id === 'saveMemory'));
});

test('Settings › Apps (Margin.app\'s window on the Mac): hide apps from the Dock, on unless turned off; nowhere else', () => {
  const state = { ...smallState(), settings: { ...smallState().settings, theme: 'arcadia' } };
  const vm = (settings: Record<string, unknown>, features: Record<string, unknown>) => buildViewModel({ state: { ...state, settings: { ...state.settings, ...settings } }, ui: { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, settingsCategory: 'apps' }, platform: { browser: 'safari', os: 'mac', features } });
  const app = vm({}, { ...SAFARI, appDock: true });
  assert.deepEqual(app.settingsTab!.categories.map((c) => c.id), ['appearance', 'tabs', 'browsing', 'apps', 'keyboard']);
  assert.equal(app.settingsTab!.current.id, 'apps');
  assert.ok(app.settingsTab!.categories.find((c) => c.id === 'apps')!.isApps);
  const f = app.settingsForm!.fields.find((x) => x.id === 'hideAppsFromDock')!;
  assert.equal(f.kind, 'toggle');
  assert.equal(f.checked, true, 'on by default');
  assert.match(f.label, /Hide apps from the Dock when Margin opens them \(might not work with some apps\)/);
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

test('page toolbar is an app-wide appearance preference, off by default', () => {
  const field = (settings = {}, features = { pageToolbar: true }) => settingsFields(settings, features).find((f) => f.id === 'pageToolbar');
  assert.equal(field({}, { pageToolbar: false }), undefined);
  assert.equal(categoryOf('pageToolbar'), 'appearance');
  assert.equal(field()?.checked, false);
  assert.equal(field({ pageToolbar: true })?.checked, true);
  assert.deepEqual(saveField(field(), true, {}), { type: 'updateSettings', payload: { patch: { pageToolbar: true } } });
  assert.equal(saveField(field(), 'true', {}), null);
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

test('Settings › Browser: offered in Margin.app\'s window on the Mac only, its own category, the choice and each browser\'s needs', () => {
  const mac = { ...SAFARI, browserChoice: true };
  assert.deepEqual(settingsCategoriesOffered({ browserChoice: true }).map((c) => c.id), ['appearance', 'tabs', 'browsing', 'browser', 'keyboard']);
  assert.ok(!settingsCategoriesOffered(SAFARI).some((c) => c.id === 'browser'), 'not in a browser\'s overlay, nor on Windows');
  assert.deepEqual(fieldsIn(settingsFields({ browserSetup: SETUP }, SAFARI), 'browser'), [], 'no feature: nothing');
  assert.deepEqual(fieldsIn(settingsFields({}, mac), 'browser'), [], 'nothing said by the app yet: nothing');
  const all = settingsFields({ browserSetup: SETUP }, mac);
  const fields = fieldsIn(all, 'browser');
  assert.deepEqual(fields.map((f) => f.id), [
    'webBrowser',
    'browserGroup:chrome',
    'browserNeed:chrome:installed',
    'browserNeed:chrome:hostFile', 'browserFix:chrome:register',
    'browserNeed:chrome:extension', 'browserFix:chrome:extensions',
    'browserNeed:chrome:outside', 'browserFix:chrome:quit',
    'browserNeed:chrome:linked',
  ], 'Safari needs nothing more than being there; Edge isn\'t installed and isn\'t chosen');
  const f = byId(fields);
  assert.equal(f.webBrowser.value, 'chrome');
  assert.deepEqual(f.webBrowser.options.map((o) => [o.id, o.label, o.selected]), [['safari', 'Safari', false], ['chrome', 'Google Chrome', true], ['edge', 'Microsoft Edge (not installed)', false]]);
  assert.match(f['browserNeed:chrome:installed'].label, /^✓ Google Chrome is installed\.$/);
  assert.match(f['browserNeed:chrome:extension'].label, /^✗ Margin is added to Chrome but turned off/);
  assert.match(f['browserNeed:chrome:outside'].label, /^✗ Chrome is open outside Margin\./);
  assert.match(f['browserNeed:chrome:linked'].label, /isn’t linked/);
  assert.equal(f['browserFix:chrome:quit'].label, 'Quit Chrome');
  assert.equal(f['browserFix:chrome:register'].label, 'Register Margin.app with Chrome');
  // Firefox's is added from a file.
  const fox = { chosen: 'safari', browsers: [{ id: 'firefox', name: 'Firefox', installed: true, running: false, outside: false, linked: false, extension: 'missing', hostFile: 'ok', fromFile: true }] };
  assert.match(byId(fieldsIn(settingsFields({ browserSetup: fox }, mac), 'browser'))['browserNeed:firefox:extension'].label, /Install Add-on From File/);
  // Linked: it's added, though none of its usual profiles say so (one kept in a folder of its own).
  const own = { ...fox, browsers: [{ ...fox.browsers[0], running: true, linked: true }] };
  assert.match(byId(fieldsIn(settingsFields({ browserSetup: own }, mac), 'browser'))['browserNeed:firefox:extension'].label, /^✓ Margin is added to Firefox/);
  // Everything met: no buttons, every row a check.
  const ready = { chosen: 'chrome', browsers: [{ ...SETUP.browsers[1], outside: false, linked: true, extension: 'on', profiles: 1, hostFile: 'ok' }] };
  const done = fieldsIn(settingsFields({ browserSetup: ready }, mac), 'browser');
  assert.ok(done.every((x) => !x.isButton), done.map((x) => x.id).join());
  assert.ok(done.filter((x) => x.id.startsWith('browserNeed:')).every((x) => x.label.startsWith('✓ ')));
  // What a button asks; anything else isn't one.
  assert.deepEqual(browserFixOf('browserFix:chrome:extensions'), { browser: 'chrome', action: 'extensions' });
  for (const bad of ['browserFix:chrome:rm', 'browserFix::quit', 'browserFix:Chrome:quit', 'wakeAll']) assert.equal(browserFixOf(bad), null, bad);
  // A table: each need says whether it applies, from what the browser said.
  assert.deepEqual(BROWSER_NEEDS.map((n) => n.id), ['installed', 'hostFile', 'extension', 'sites', 'outside', 'linked']);
});

test('Settings › Browser is where Margin is set up: its own permission first, with the way to it while it is missing', () => {
  const mac = { ...SAFARI, browserChoice: true };
  const rows = (access: unknown, browsers: object[] = SETUP.browsers) => fieldsIn(settingsFields({ browserSetup: { ...SETUP, browsers, access } }, mac), 'browser');
  assert.deepEqual(rows('on').slice(0, 2).map((f) => [f.id, f.label]), [['browserNeed:margin:access', '✓ Margin may show your apps and pages in its window.'], ['webBrowser', 'Open web pages in']]);
  // (Where macOS keeps it differs by its version.)
  for (const [access, where] of [['accessibility', /then Accessibility, and turn on Margin/], ['protection', /then System & App Protection Override/]] as const) {
    const [need, fix] = rows(access);
    assert.match(need.label, /^✗ Margin can’t show your apps and pages yet/);
    assert.match(need.label, where);
    assert.deepEqual([need.error, fix.id, fix.label], [true, 'browserFix:margin:access', 'Open System Settings']);
    assert.deepEqual(browserFixOf(fix.id), { browser: 'margin', action: 'access' });
  }
  assert.equal(rows('granted')[0].id, 'webBrowser', 'no word it knows: nothing said');
  // Safari's: whether Margin in it may run on every website, once it has said.
  const safari = (sites: unknown) => byId(rows('on', [{ ...SETUP.browsers[0], sites }]))['browserNeed:safari:sites'];
  assert.equal(safari(undefined), undefined);
  assert.match(safari(true).label, /^✓ Margin works on every website in Safari/);
  assert.match(safari(false).label, /^✗ Margin isn’t allowed on every website in Safari yet/);
});

test('Settings › Browser: only an installed browser is chosen; what Margin.app says is checked, never trusted as it came', () => {
  const mac = { ...SAFARI, browserChoice: true };
  const choice = byId(settingsFields({ browserSetup: SETUP }, mac)).webBrowser;
  assert.deepEqual((saveField(choice, 'safari', { browserSetup: SETUP }) as Saved).payload.patch, { webBrowser: 'safari' });
  assert.equal(saveField(choice, 'edge', { browserSetup: SETUP }), null, 'not installed');
  assert.equal(saveField(choice, 'chrome', { browserSetup: SETUP }), null, 'the one chosen already');
  assert.equal(saveField(choice, 'vivaldi', { browserSetup: SETUP }), null, 'not one Margin hosts');
  assert.equal(categoryOf('webBrowser'), 'browser');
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
