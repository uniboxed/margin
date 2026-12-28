// Margin's keyboard shortcut defaults have one source: the core (app/shared/core/src/shortcuts.rs settings_defaults,
// per OS), sent in the page's hello as `shortcuts`. tests/fixtures/shortcut-defaults.json is exactly what it sends (the
// Rust tests check that). Here: the app host takes them from the hello, Settings shows and resets to them (Windows'
// on Windows, never the Mac's), and the extension's own copy (used while Margin.app isn't linked: what a copy sends
// the app as its `keys`, its page listener's navigation keys) agrees with them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settingsFields, runField, shortcutTaken, keyDefaultsOf, type SettingsField } from '../app/shared/ui/settings-form.ts';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { keyBindings } from '../extension/background/link.ts';
import { format } from '../extension/shared/shortcuts.ts';
import { NAVIGATION_DEFAULTS } from '../extension/shared/navigation-defaults.ts';
import { capabilities as webkit } from '../extension/engines/webkit/safari/capabilities.ts';
import { capabilities as chromium } from '../extension/engines/chromium/capabilities.ts';
import { DEFAULT_SETTINGS } from '../extension/state/model.ts';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/shortcut-defaults.json', import.meta.url), 'utf8'));
const SAFARI = { sleepTabs: 'close', blockGestures: true, newTabHint: true, search: 'app', marginFullscreen: false };
const byId = (fields: SettingsField[]) => Object.fromEntries(fields.map((f) => [f.id, f]));
// The settings as the page's state has them: the model fills the navigation keys with the build's (Safari's) defaults.
const SAVED = { ...DEFAULT_SETTINGS, shortcuts: { ...webkit.navigation } };
const NAV: Record<string, string> = { nextTab: 'next-tab', prevTab: 'prev-tab', nextSpace: 'next-space', prevSpace: 'prev-space' };

test('the app host takes the core\'s shortcut defaults from the hello (and Windows\' OS as Windows\' hello names it)', () => {
  const post = async () => null;
  const hello = { windowId: 1, profile: '', browser: 'safari', mode: 'fullscreen', platform: { browser: 'safari', os: 'windows', app: true }, state: null, windows: [], theme: null };
  const win = createAppHost({ hello: { ...hello, shortcuts: fixture.windows }, post });
  assert.deepEqual(win.platform.features.shortcuts, fixture.windows);
  assert.equal(win.platform.os, 'win', 'Windows\' hosted window says `windows`');
  const mac = createAppHost({ hello: { ...hello, platform: { ...hello.platform, os: 'mac' }, shortcuts: fixture.mac }, post });
  assert.deepEqual(mac.platform.features.shortcuts, fixture.mac);
  assert.equal(mac.platform.os, 'mac');
  assert.equal(createAppHost({ hello, post }).platform.features.shortcuts, null, 'none said: none');
  assert.equal(keyDefaultsOf({ defaults: { 'next-tab': 'Banana' }, readAsDefault: { 'next-tab': [3] } })!.defaults['next-tab'], undefined, 'only combinations');
});

test('Settings shows and resets to the core\'s defaults: Windows\' on Windows, never the Mac\'s', () => {
  const win = byId(settingsFields(SAVED, { ...SAFARI, shortcuts: fixture.windows }));
  for (const [id, command] of Object.entries(NAV)) assert.equal(win[id].value, format(fixture.windows.defaults[command]), id);
  assert.equal(win.nextTab.value, '⌃⌥↓', 'Ctrl+Alt+↓, not ⌥⌘↓');
  assert.equal(win.sidebarShortcut.value, format(fixture.windows.defaults['toggle-sidebar']));
  // Margin.app's own keys aren't Windows' yet (the core has none there): not drawn, never a Mac default.
  for (const id of ['togglePin', 'spaceDigits', 'paneFocus']) assert.ok(!(id in win), id);
  assert.ok(win.resetShortcuts.isButton);
  // A key the person chose stays as chosen.
  const own = byId(settingsFields({ ...SAVED, shortcuts: { ...SAVED.shortcuts, nextTab: 'Ctrl+Shift+KeyJ' } }, { ...SAFARI, shortcuts: fixture.windows }));
  assert.equal(own.nextTab.value, '⌃⇧J');
  assert.equal(own.prevTab.value, '⌃⌥↑');
  // Reset: the core's defaults for Windows.
  assert.deepEqual(runField(own.resetShortcuts, fixture.windows), { type: 'updateSettings', payload: { patch: {
    sidebarShortcut: 'Alt+KeyS',
    shortcuts: { nextTab: 'Ctrl+Alt+ArrowDown', prevTab: 'Ctrl+Alt+ArrowUp', nextSpace: 'Ctrl+Alt+ArrowRight', prevSpace: 'Ctrl+Alt+ArrowLeft' },
    appKeys: {},
  } } });
  // Taken: against the keys Windows holds.
  assert.match(shortcutTaken('sidebarShortcut', 'Ctrl+Alt+ArrowDown', SAVED, fixture.windows)!, /Next tab/);
  assert.match(shortcutTaken('nextTab', 'Ctrl+KeyT', SAVED, fixture.windows)!, /New tab/);
  assert.equal(shortcutTaken('sidebarShortcut', 'Alt+Meta+ArrowDown', SAVED, fixture.windows), null, 'the Mac\'s isn\'t held there');
  // The Mac: its own, as before.
  const mac = byId(settingsFields(SAVED, { ...SAFARI, shortcuts: fixture.mac }));
  assert.deepEqual([mac.nextTab.value, mac.nextSpace.value, mac.sidebarShortcut.value, mac.togglePin.value, mac.spaceDigits.value, mac.paneFocus.value], ['⌥⌘↓', '⌥⌘→', '⌥S', '⌘D', '⌃1–9', '⌃⌥ ←→↑↓']);
  const changed = byId(settingsFields({ ...SAVED, sidebarShortcut: 'Alt+KeyD' }, { ...SAFARI, shortcuts: fixture.mac }));
  const reset = (runField(changed.resetShortcuts, fixture.mac) as any).payload.patch;
  assert.deepEqual(reset.shortcuts, NAVIGATION_DEFAULTS['safari-2']);
  assert.equal(reset.appKeys.togglePin, 'Meta+KeyD');
  assert.equal(reset.appKeys.spaceDigits, 'Ctrl+Digit1');
  assert.match(shortcutTaken('sidebarShortcut', 'Alt+Meta+ArrowDown', SAVED, fixture.mac)!, /Next tab/);
  // Before the core said (never in Margin.app: its hello says them): no defaults drawn, rather than a wrong one.
  const none = byId(settingsFields(SAVED, SAFARI));
  for (const id of ['shortcutsHelp', 'sidebarShortcut', 'nextTab', 'togglePin', 'resetShortcuts']) assert.ok(!(id in none), id);
  assert.equal(runField(own.resetShortcuts, null), null);
});

test('the extension\'s own copy of the defaults agrees with the core\'s (tests/fixtures/shortcut-defaults.json)', () => {
  // Safari's (WebKit) copy: what it sends Margin.app by default is the core's Mac defaults, exactly.
  const sent = keyBindings({ shortcuts: webkit.navigation });
  for (const [command, combos] of Object.entries(sent)) assert.deepEqual(combos, [fixture.mac.defaults[command]], command);
  assert.deepEqual(Object.keys(fixture.mac.defaults).filter((c) => !(c in sent)), ['new-window'], 'every one but ⌘N (the app\'s own)');
  assert.equal(DEFAULT_SETTINGS.sidebarShortcut, fixture.mac.defaults['toggle-sidebar']);
  for (const [id, command] of Object.entries(NAV)) assert.equal((webkit.navigation as Record<string, string>)[id], fixture.mac.defaults[command], id);
  // Chromium's: its navigation keys are ⌃⌘ + arrows (Chrome refuses ⌥⌘ in a manifest), the rest the Mac's; on Windows
  // the core reads every build's navigation keys, today's and past ones, as Windows' defaults.
  const chrome = keyBindings({ shortcuts: chromium.navigation });
  for (const [command, combos] of Object.entries(chrome)) if (!Object.values(NAV).includes(command)) assert.deepEqual(combos, [fixture.mac.defaults[command]], command);
  for (const nav of Object.values(NAVIGATION_DEFAULTS)) {
    for (const [id, command] of Object.entries(NAV)) assert.ok(fixture.windows.readAsDefault[command].includes((nav as Record<string, string>)[id]), `${id} ${(nav as Record<string, string>)[id]}`);
  }
  assert.ok(fixture.windows.readAsDefault.palette.includes(sent.palette[0]), 'the palette\'s ⌘T: Ctrl+T on Windows');
});

// What Settings saves for its shortcuts is the shape Margin's window keeps (core session/window_source.rs clean_settings:
// `shortcuts` and `appKeys` each an object of at most 50 strings, else dropped whole): every key's change, and Reset.
test('Settings\' shortcut changes are objects of strings, as the core keeps them', async () => {
  const { saveField } = await import('../app/shared/ui/settings-form.ts');
  const kept = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 50
    && Object.entries(v).every(([k, s]) => k.length <= 60 && typeof s === 'string' && s.length <= 200);
  for (const said of [fixture.mac, fixture.windows]) {
    const f = byId(settingsFields({ ...SAVED, sidebarShortcut: 'Alt+KeyD' }, { ...SAFARI, shortcuts: said }));
    const patches = [(runField(f.resetShortcuts, said) as { payload: { patch: Record<string, unknown> } }).payload.patch];
    for (const field of Object.values(f).filter((x) => x.isShortcut && x.id !== 'sidebarShortcut')) {
      const combo = field.id === 'spaceDigits' || field.id === 'itemDigits' ? 'Alt+Meta+Digit4' : field.id === 'paneFocus' || field.id === 'paneMove' ? 'Alt+Meta+ArrowUp' : 'Ctrl+Shift+KeyJ';
      patches.push((saveField(field, combo, SAVED) as { payload: { patch: Record<string, unknown> } }).payload.patch);
    }
    for (const p of patches) for (const k of ['shortcuts', 'appKeys']) if (k in p) assert.ok(kept(p[k]), `${k}: ${JSON.stringify(p[k])}`);
    assert.ok(patches.some((p) => 'shortcuts' in p));
  }
});
