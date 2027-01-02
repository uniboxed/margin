// A private window of Margin's own (⇧⌘N), its page (app/shared/ui/private-window.ts): its pages are tab rows of the one space
// "Private", nothing of the library is in it, and **its page asks the app for nothing outside the list the app takes from one**
// (docs/PROTOCOL.md "Private windows"; the app looks at each again: margin-core session/private_window_tests.rs). How each theme
// draws one: tests/theme/private-margin-window.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { ACTIONS } from '../app/shared/ui/actions.ts';
import { browserRows } from '../app/shared/ui/browsers/list.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { pageCard } from '../app/shared/ui/page-card.ts';
import { accessNotice, asPrivateWindow, KEEPS_NOTHING, PRIVATE_PERFORMS, privateHistory, privateMay, privateRequest, REFUSED } from '../app/shared/ui/private-window.ts';
import { spaceScheme } from '../app/shared/ui/space-theme.ts';
import { settingsFields } from '../app/shared/ui/settings-form.ts';
import { SHARED_SIDEBAR_WIDTH, themeOwnSettings } from '../app/shared/ui/theme-schema.ts';
import { buildViewModel, paletteItems } from '../app/shared/ui/view-model.ts';
import { MAC } from './support/app-platform.ts';
import { tick } from './support/wait.ts';
import { privatePage, privateWhole, privateWindowState, smallState, W } from './ui/fixtures.ts';

const ICON = 'data:image/png;base64,iVBORw0KGgo=';
const command = (id: string, title: string) => ({ id, command: id, title: [{ text: title }], words: [title.toLowerCase()], icon: 'page', key: null, on: true, run: [['tab.new', null]], order: 0 });
const rows = [
  privatePage(1, 'https://one.example/a', 'First page', { audible: true, icon: ICON }),
  privatePage(2, 'https://two.example/', 'Second page', { active: true, back: true, loading: true }),
  privatePage(3, 'https://three.example/', '', { muted: true, icon: 'https://three.example/favicon.ico' }),
];
const COMMANDS = [command('new-tab', 'New Tab'), command('private-window', 'New Private Window'), command('close-tab', 'Close Tab'), command('reload', 'Reload'),
  command('copy-url', 'Copy URL'), command('open-library', 'Open Library'), command('ask', 'Ask')];
const features = { privateWindows: true, ask: true, appSearch: true, history: true, spaceThemes: true };
const platform = { browser: 'safari', os: 'mac', features } as any;
const build = (state: any, ui: Record<string, unknown> = {}) => buildViewModel({ state: asPrivateWindow(state, W), ui: { windowId: W, ...ui }, platform } as any);

test('its pages are the rows of its one space, with what a tab\'s row says, the newest first', () => {
  const vm = build(privateWindowState({ rows }));
  assert.equal(vm.window.isPrivate, true);
  assert.deepEqual([vm.space.name, vm.space.tabCount, vm.spaces.length], ['Private', 3, 0], 'its name, and no other space to go to');
  assert.deepEqual(vm.space.rows.map((r: any) => [r.id, r.title, r.active, r.loading, r.audible, r.muted]), [
    [3, 'three.example', false, false, false, true], [2, 'Second page', true, true, false, false], [1, 'First page', false, false, true, false],
  ]);
  assert.equal((vm.space.rows[2] as any).icon, ICON);
  assert.equal((vm.space.rows[0] as any).icon ?? null, null, 'a picture at an address is never asked for');
  assert.deepEqual([vm.tab?.id, vm.address.url], [2, 'https://two.example/']);
  assert.deepEqual([vm.space.privates.length, vm.space.canClear, vm.media, vm.mediaDeck.length], [0, false, null, 0], 'no player, nothing to clear');
  assert.equal(buildViewModel({ state: smallState(), ui: { windowId: W }, platform } as any).window.isPrivate, false);
});

test('Back and Forward: what a page said of its history, one half not known lit as in a normal tab; while it loads, as it was', () => {
  const said = (...its: Record<string, unknown>[]) => privateHistory(privateWindowState({ rows: its.map((more, i) => ({ ...privatePage(i + 1, 'https://one.example/', 'One'), back: undefined, forward: undefined, ...more })) })).map((p) => [p.tabId, p.back, p.forward]);
  assert.deepEqual(said({ back: false, forward: true }, { back: false }, { forward: false }, {}), [[1, false, true], [2, false, true], [3, true, false], [4, true, true]]);
  assert.deepEqual(said({ loading: true }, { loading: true, back: true, forward: false }), [[2, true, false]]);
  assert.deepEqual(privateHistory(smallState()), [], 'a normal window\'s pages say it themselves');
});

test('nothing of the library is in it, whatever came with its state', () => {
  const lib = smallState(), state = { ...lib, ...privateWindowState({ rows }), pins: lib.pins, favorites: [{ id: 'f', url: 'https://kept.example/' }], folders: lib.folders, archive: lib.archive, tabs: lib.tabs, tabSpace: lib.tabSpace, favicons: lib.favicons, learned: { x: 1 }, undo: 'Clear', apps: [{ name: 'Notes' }] };
  const its = asPrivateWindow(state as any, W)!;
  assert.deepEqual([its.pins, its.favorites, its.folders, its.splits, its.archive, its.favicons, its.learned, its.undo, its.apps], [[], [], [], [], [], {}, undefined, undefined, undefined]);
  assert.deepEqual(Object.keys(its.tabs), ['1', '2', '3']);
  assert.ok(!JSON.stringify(build(state)).includes('news.example'));
  assert.equal(asPrivateWindow(lib as any, W), lib, 'a normal window\'s state is left alone');
});

test('the browser\'s own whole window is one row of its own, with no address of Margin\'s over it', () => {
  const vm = build(privateWindowState({ rows: [privateWhole(4, { active: true })], access: false }));
  assert.deepEqual(vm.space.privates.map((p: any) => [p.id, p.title, p.active]), [['private-4', 'Private Window', true]]);
  assert.deepEqual([vm.space.rows.length, vm.space.tabCount, vm.tab], [0, 1, null]);
});

test('the line about private windows: while Margin isn\'t let in, until it\'s answered or was put off', () => {
  const said = (more: Record<string, unknown>, access: boolean | null = false, ui = {}) => build(privateWindowState({ access, more }), ui).notice;
  assert.deepEqual([said({})?.text, said({})?.actions.map((a: any) => a.label)], ['To have private pages in Margin’s own look, allow Margin in private windows.', ['Open Safari’s Settings', 'Not Now']]);
  assert.equal(said({ notNow: true }), null);
  assert.equal(said({}, null), null, 'not known: nothing said');
  assert.equal(said({}, true), null);
  assert.equal(said({}, false, { privateAsked: true }), null, 'answered here');
  assert.equal(accessNotice(smallState()), null);
  assert.equal(KEEPS_NOTHING, 'Margin keeps nothing you open here. Files you download stay.');
});

test('the command bar: what\'s typed, the window\'s own pages, the few commands', () => {
  const state = asPrivateWindow({ ...smallState(), ...privateWindowState({ rows, commands: COMMANDS }), learned: { 'fi': { 'cmd:reload': 9 } } } as any, W);
  const list = (query: string, more = {}) => paletteItems(state, { windowId: W, palette: { open: true, query, ...more } } as any, platform).map((i: any) => [i.kind, i.title]);
  assert.ok(list('').every(([kind]) => kind === 'tab'), `nothing typed: its open pages at most: ${JSON.stringify(list(''))}`);
  assert.deepEqual(list('First').map(([, title]) => title).sort(), ['First', 'First page']);
  assert.ok(list('news').every(([kind]) => kind === 'go' || kind === 'search'), JSON.stringify(list('news')));
  assert.ok(list('new private').some(([, title]) => title === 'New Private Window'));
  for (const query of ['library', 'ask', 'settings', 'pin', 'space']) assert.ok(!list(query).some(([kind]) => kind === 'command'), query);
  const commands = list('', { site: 'actions' }).map(([, title]) => title);
  assert.ok(!commands.includes('Open Library') && !commands.includes('Ask'), JSON.stringify(commands));
});

test('its commands run its own buttons, on the page in front', () => {
  const run = (state: any) => Object.fromEntries((asPrivateWindow(state, W) as any).commands.list.map((c: any) => [c.id, c.on ? c.run[0] : null]));
  const state = (its: any[]) => privateWindowState({ rows: its, commands: COMMANDS });
  assert.deepEqual(run(state(rows)), { 'new-tab': ['tab.new', null], 'private-window': ['private.new', null], 'close-tab': ['tab.close', 2], reload: ['nav.reload', null], 'copy-url': ['tab.copyUrl', 2] });
  assert.deepEqual(run(state([])), { 'new-tab': ['tab.new', null], 'private-window': ['private.new', null], 'close-tab': null, reload: null, 'copy-url': null });
  assert.deepEqual(run(state([privateWhole(4, { active: true })]))['close-tab'], ['private.close', 'private-4']);
  // One whose browser's Margin went: known by nothing, and only closed.
  const lost = run(state([{ ...privatePage(5, 'https://x.example/', ''), url: undefined, title: undefined, name: 'Private Window', active: true, lost: true }]));
  assert.deepEqual([lost['close-tab'], lost.reload, lost['copy-url']], [['tab.close', 5], null, null]);
});

test('a row\'s menu offers what a private window does, and an empty sidebar\'s nothing', () => {
  const state: any = asPrivateWindow(privateWindowState({ rows }), W), space = build(privateWindowState({ rows })).space;
  for (const look of [undefined, 'compact'] as const) {
    const menu = menuItems({ kind: 'tab', id: 1, look } as any, { state, space, features });
    assert.deepEqual(menu.map((i) => i.separator ? '-' : i.label), ['Copy URL', 'Mute Tab', '-', 'New Private Window', '-', 'Close Tab']);
    assert.ok(menu.every((i) => i.separator || privateMay(i.action!, i.arg)), 'each is one it may do');
  }
  assert.ok(menuItems({ kind: 'tab', id: 3 } as any, { state, space, features }).some((i) => i.label === 'Unmute Tab'));
  assert.ok(!menuItems({ kind: 'tab', id: 2 } as any, { state, space, features }).some((i) => /mute/i.test(i.label)), 'silent: nothing to mute');
});

test('what its page may do: no action of the library\'s, and every other name refused', () => {
  const its = Object.keys(ACTIONS).filter((name) => privateMay(name, name === 'menu.open' ? 'tab' : undefined));
  assert.ok(its.length > 20 && its.length < 40, its.join(' '));
  for (const name of its) assert.doesNotMatch(name, /^(pin|pins|favorite|folder|split|space|today|archive|themes?|ask|library|boost|easel|notes?|media|brief|addOn|downloads|activity|settings|newSpace|editor|rename|undo|peek|preview|background)\./, name);
  for (const arg of ['space', 'add', 'folder', 'pin', undefined]) assert.equal(privateMay('menu.open', arg), false, String(arg));
});

// ---- what leaves the page ----

const TAKEN = new Set(['private.open', 'private.show', 'private.close', 'private.dismiss', 'private.outside', 'private.act', 'private.notNow', 'private.allow',
  'newTab', 'search', 'navigateTab', 'goBack', 'goForward', 'reload', 'stop', 'copyUrl', 'newWindow', 'closeTab', 'search.suggest', 'where.opens', 'updateSettings', 'openLauncher']);
const DOES = new Set(['navigate', 'back', 'forward', 'reload', 'stop', 'mute', 'unmute', 'focus', 'close']);

const ask = (type: string, payload: any = {}) => privateRequest(type, payload, { windowId: W, rows });

test('its requests are put as the app takes them: a page by its row\'s id', () => {
  assert.deepEqual(ask('activateTab', { tabId: 1 }), { type: 'private.show', payload: { windowId: W, id: 'private-1' } });
  assert.deepEqual(ask('closeTab', { tabId: 1 }), { type: 'private.close', payload: { windowId: W, id: 'private-1' } });
  assert.deepEqual(ask('closeTab'), { type: 'closeTab', payload: { windowId: W } });
  assert.deepEqual(ask('muteTab', { tabId: 1 })?.payload, { windowId: W, id: 'private-1', do: 'mute' });
  assert.deepEqual(ask('muteTab', { tabId: 3 })?.payload, { windowId: W, id: 'private-3', do: 'unmute' });
  assert.deepEqual(ask('goBack')?.payload, { windowId: W, id: 'private-2', do: 'back' }, 'the one in front');
  assert.deepEqual(ask('goForward', { tabId: 3 })?.payload, { windowId: W, id: 'private-3', do: 'forward' });
  assert.deepEqual(ask('navigateTab', { tabId: 2, url: 'https://four.example/' }), { type: 'navigateTab', payload: { windowId: W, id: 'private-2', url: 'https://four.example/' } });
  assert.deepEqual(ask('navigateTab', { tabId: 2, query: 'lisbon' }), { type: 'navigateTab', payload: { windowId: W, id: 'private-2', query: 'lisbon' } });
  assert.deepEqual(ask('newTab', { url: 'https://four.example/', spaceId: 'home', index: 3, openerTabId: 11 }), { type: 'newTab', payload: { windowId: W, url: 'https://four.example/' } }, 'nothing said of where');
  // The sidebar's own two settings.
  assert.deepEqual(ask('updateSettings', { patch: { sharedSidebarWidth: 280 } })?.payload.patch, { sharedSidebarWidth: 280 });
  assert.deepEqual(ask('updateSettings', { patch: { sidebarPinnedOpen: false } })?.payload.patch, { sidebarPinnedOpen: false });
  for (const patch of [{}, { theme: 'aero' }, { sidebarPinnedOpen: true, theme: 'aero' }, { sharedSidebarWidth: '280' }, { sidebarPinnedOpen: 1 }]) assert.equal(ask('updateSettings', { patch }), null, JSON.stringify(patch));
});

test('its sidebar\'s width is kept by the one name every theme reads, and the app keeps it by that name too', () => {
  const sent = Object.keys(ask('updateSettings', { patch: { [SHARED_SIDEBAR_WIDTH]: 312 } })!.payload.patch as object);
  assert.deepEqual(sent, [SHARED_SIDEBAR_WIDTH]);
  // What a theme draws from once it comes back with the settings, whatever the theme.
  for (const id of ['arcadia', 'ubuntu']) {
    const manifest = JSON.parse(readFileSync(new URL(`../app/shared/ui/themes/${id}/theme.json`, import.meta.url), 'utf8'));
    assert.equal(parseFloat(themeOwnSettings({ [sent[0]!]: 312 }, manifest, id)?.sidebarWidth), 312, id);
  }
  const core = readFileSync(new URL('../app/shared/core/src/session/private_window.rs', import.meta.url), 'utf8');
  assert.match(core, new RegExp(`^const WIDTH: &str = "${sent[0]}";$`, 'm'));
});

test('a page whose window isn\'t there yet: a tab in its own place at once, that can be copied and closed', () => {
  // (As the core says one: not known yet whether it will be its page alone, so not `bare`.)
  const opening = (n: number, more: Record<string, unknown> = {}) => ({ ...privateWhole(n, { active: true }), name: 'four.example', url: 'https://four.example/x', opening: true, loading: true, ...more });
  const its = (row: any) => privateWindowState({ rows: [{ ...rows[0] }, { ...rows[1], active: false }, row], commands: [...COMMANDS, command('go-back', 'Go Back')] });
  const vm = build(its(opening(3)));
  assert.deepEqual([vm.space.privates.length, vm.space.tabCount, vm.tab?.id, vm.address.url], [0, 3, 3, 'https://four.example/x'], 'no row of the browser\'s own whole window');
  assert.deepEqual(vm.space.rows.map((r: any) => [r.id, r.title, r.active, r.loading]), [[3, 'four.example', true, true], [2, 'Second page', false, true], [1, 'First page', false, false]]);
  const runs = Object.fromEntries((asPrivateWindow(its(opening(3)), W) as any).commands.list.map((c: any) => [c.id, c.on ? c.run[0] : null]));
  assert.deepEqual([runs['close-tab'], runs['copy-url'], runs.reload, runs['go-back']], [['tab.close', 3], ['tab.copyUrl', 3], null, null]);
  const there = build(its({ ...privatePage(3, 'https://four.example/x', 'Fourth page', { active: true, loading: true }) }));
  assert.deepEqual(there.space.rows.map((r: any) => r.id), [3, 2, 1], 'the same row, once it\'s there');
  assert.equal(build(its(opening(3, { loading: undefined }))).tab?.loading, false, 'its card up: it waits for nothing');
  // One with no address yet: the page a page opened.
  const bare = build(its({ ...opening(3), name: 'Private Window', url: undefined }));
  assert.deepEqual([bare.space.rows[0]!.title, bare.tab?.id, !!bare.launcher], ['Private Window', 3, false]);
  // Nothing is asked of a page that isn't there: only shown, closed, and what's typed over it goes to the app, which opens it.
  const list = its(opening(3)).private, from = (type: string, payload: any = {}) => privateRequest(type, payload, { windowId: W, rows: list });
  for (const type of ['goBack', 'goForward', 'reload', 'stop', 'muteTab']) assert.deepEqual([from(type, { tabId: 3 }), type === 'muteTab' ? null : from(type)], [null, null], type);
  assert.deepEqual(from('closeTab', { tabId: 3 })?.payload, { windowId: W, id: 'private-3' });
  assert.deepEqual(from('navigateTab', { tabId: 3, url: 'https://five.example/' }), { type: 'navigateTab', payload: { windowId: W, id: 'private-3', url: 'https://five.example/' } });
});

test('an address no page has, a page that isn\'t there, and any other name: nothing asked', () => {
  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'margin://settings', 'about:blank', '', 7, `https://x.example/${'a'.repeat(9000)}`]) {
    assert.equal(ask('newTab', { url }), null, String(url).slice(0, 40));
    assert.equal(ask('navigateTab', { tabId: 2, url }), null);
    assert.equal(ask('private.open', { url }), null);
  }
  for (const type of ['activateTab', 'closeTab', 'muteTab', 'reload']) assert.equal(ask(type, { tabId: 99 }), null, type);
  assert.equal(ask('private.show', { id: 'private-99' }), null);
  for (const type of ['pinTab', 'setSpace', 'addSpace', 'history.search', 'easel.list', 'addOn.choices', 'ask.send', 'workspace', 'updateThemeSettings', 'sidebarScroll', 'setSidebarScroll', 'downloads', 'splitTabs', 'clearToday', 'brandNewRequest', '__proto__', 'constructor']) {
    assert.equal(ask(type, { tabId: 1, id: 'private-1' }), null, type);
  }
});

const hello = (state: any) => ({ windowId: W, profile: 'P1', browser: 'safari', host: 'app-window', mode: 'windowed', platform: MAC, state, windows: [{ windowId: W, state: 'windowed', focused: true, activeTabId: 11 }], theme: null });
function bridge() {
  const posts: Record<string, any>[] = [];
  return { posts, post: async (op: string, body: Record<string, any> = {}) => { posts.push({ op, ...body }); return op === 'send' ? JSON.stringify({ ok: true, result: null }) : null; } };
}

test('the page\'s host: every request and every press asked of it, and only what the app takes leaves', async () => {
  const b = bridge(), host = createAppHost({ hello: hello(privateWindowState({ rows })), post: b.post, warn: () => {}, note: () => {} }) as any;
  // Every request the page's code can name, with what a page of its own would have in it.
  const code = ['runtime', 'host-app', 'actions', 'next-space', ...['activity', 'add-ons', 'boosts', 'card', 'downloads', 'easels', 'editor', 'library-panels', 'resize', 'rename', 'scroll', 'settings', 'tab-selection'].map((n) => `behaviors/${n}`)]
    .map((name) => readFileSync(new URL(`../app/shared/ui/${name}.ts`, import.meta.url), 'utf8')).join('\n');
  const names = new Set([...code.matchAll(/'([a-zA-Z]+(?:\.[a-zA-Z]+)*)'/g)].map((m) => m[1]!));
  assert.ok(names.size > 300 && names.has('setSpace') && names.has('private.open'));
  const payload = { windowId: W, tabId: 2, id: 'private-2', url: 'https://four.example/', query: 'words', spaceId: 'home', pinId: 'pa', settings: true, patch: { theme: 'aero' }, on: true, active: true, action: 'open', value: 1 };
  for (const name of names) {
    void host.send(name, payload);
    try { host.perform(name, payload); } catch { /* (no such press) */ }
    void host.ask?.(name, payload);
  }
  host.suggest('secret');
  host.searchHistory('secret');
  host.picked?.('sec', 'cmd:reload');
  await tick();
  const sent = b.posts.filter((p) => p.op === 'send'), performed = b.posts.filter((p) => p.op === 'perform');
  assert.ok(sent.length > 10 && performed.length > 3, 'what it takes still goes');
  for (const p of sent) {
    assert.ok(TAKEN.has(p.type), `asked: ${p.type}`);
    if (p.type === 'private.act') assert.ok(DOES.has(p.payload.do), p.payload.do);
    assert.ok(!JSON.stringify(p.payload).includes('home') && !('tabId' in p.payload) && !('pinId' in p.payload), `nothing of the library's: ${JSON.stringify(p)}`);
  }
  for (const p of performed) assert.ok(PRIVATE_PERFORMS.has(p.name), `pressed: ${p.name}`);
  assert.deepEqual([...new Set(b.posts.map((p) => p.op))].filter((op) => !['send', 'perform', 'layout', 'drawn', 'appearance', 'cover'].includes(op)), [], 'no other word to the app');
  assert.ok(!b.posts.some((p) => JSON.stringify(p).includes('secret')), 'nothing typed goes out while it\'s typed');
  assert.equal(await host.send('pinTab', { tabId: 2 }), undefined);
  assert.equal(host.takeFailure()?.error, REFUSED.error, 'said as the app says it');
});

test('the page\'s host: its features, and a window that\'s private stays it', () => {
  const b = bridge(), host = createAppHost({ hello: hello(privateWindowState({ rows })), post: b.post, warn: () => {} }) as any;
  for (const feature of ['ask', 'themeStore', 'history', 'appSearch', 'addOns', 'briefAi']) assert.equal(host.platform.features[feature], false, feature);
  assert.equal(host.platform.features.privateWindows, true, 'another private window from here');
  assert.equal(host.frontTabId, 2, 'its page in front, not the one the window list knows');
  host.receive({ type: 'state', state: smallState() });
  void host.send('setSpace', { spaceId: 'work' });
  assert.ok(!b.posts.some((p) => p.type === 'setSpace'), 'said to be private once, it asks as one');
});

// ---- its look ----

test('its light or dark: dark, whatever the theme was given', () => {
  const state = (settings: Record<string, unknown>) => asPrivateWindow(privateWindowState({ theme: 'aero', settings: { theme: 'aero', themes: { aero: settings } } }), W) as any;
  for (const settings of [{}, { marginScheme: 'light' }, { marginScheme: 'dark' }]) assert.equal(spaceScheme(state(settings), 'private', { themeScheme: true }), 'dark');
  assert.equal(spaceScheme(state({}), 'private', {}), 'dark');
});

test('a page whose browser\'s Margin went: a card that says so, with its Close', () => {
  const card = pageCard({ state: 'failed', name: 'Private Window', browser: { id: 'chrome', name: 'Chrome', tabbed: false, bundle: 'com.google.Chrome' } as any, why: 'privateLost' });
  assert.deepEqual([card.label, card.detail, card.button, card.action, card.other], ['Margin can’t show this private page any more.', 'Margin in Chrome stopped, or isn’t allowed in private windows now.', 'Close Page', 'dismiss', null]);
});

// ---- Settings, in a normal window ----

const setup = (safari: Record<string, unknown>, chrome: Record<string, unknown> = {}) => ({ access: 'on', chosen: 'safari', browsers: [
  { id: 'safari', name: 'Safari', installed: true, state: 'ready', tabbed: true, ...safari },
  { id: 'chrome', name: 'Google Chrome', short: 'Chrome', installed: true, state: 'ready', linked: true, extension: 'on', hostFile: 'ok', ...chrome },
] });
const its = (list: { id: string }[]) => list.filter((f) => f.id.startsWith('privateLook:')) as any[];

test('Settings: under the browser private windows open in, while Margin isn\'t let into them', () => {
  const row = (settings: Record<string, unknown>) => its(browserRows(settings, [], null)).map((f) => [f.id, f.title, f.label]);
  const said = 'To have private pages in Margin’s own look, allow Margin in private windows.';
  assert.deepEqual(row({ browserSetup: setup({ privateAccess: false }) }), [['privateLook:safari', said, 'Open Safari’s Settings']]);
  assert.deepEqual(row({ browserSetup: setup({ privateAccess: false }, { privateAccess: true }), privateBrowser: 'chrome' }), [], 'the one they open in is let in');
  assert.deepEqual(row({ browserSetup: setup({}, { privateAccess: false }), privateBrowser: 'chrome' }), [['privateLook:chrome', said, 'Open Chrome’s Settings']]);
  assert.deepEqual(row({ browserSetup: setup({}) }), [], 'not known: nothing said');
  assert.deepEqual(row({ browserSetup: setup({}), privateLookAsked: true }).length, 1, 'not known, and put off once: the way back to it');
  assert.deepEqual(row({ browserSetup: setup({ privateAccess: true }), privateLookAsked: true }), []);
  assert.deepEqual(row({ browserSetup: setup({ privateAccess: false, state: 'new' }) }), [], 'its steps come first');
});

test('Settings: in the page\'s form, right after what it\'s about', () => {
  const s = { browserSetup: setup({ privateAccess: false }) };
  // (Margin's own window's, and the add-on's own page.)
  for (const appSearch of [true, false]) {
    const list = settingsFields(s, { browser: 'safari', browserChoice: true, privateWindows: true, appSearch } as any, { os: 'mac' } as any), at = list.findIndex((f) => f.id === 'privateBrowser');
    assert.ok(at >= 0);
    assert.equal(list[at + 1].id, 'privateLook:safari', String(appSearch));
  }
  assert.equal(its(settingsFields(s, { browser: 'safari', browserChoice: true, privateWindows: false } as any, { os: 'mac' } as any)).length, 0);
});
