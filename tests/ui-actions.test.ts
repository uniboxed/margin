// A theme's actions (app/shared/ui/actions.ts): every argument checked against
// the host's state before anything is sent, and each action mapped to a
// request Margin.app's core takes (app/shared/core: the library's actions and
// the session's own) with the payload Arcadia's sidebar and palette send.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, BEHAVIOR_ONLY, checkAction, contextFromState, requestFor, type ActionRequest } from '../app/shared/ui/actions.ts';
import { paletteItems } from '../app/shared/ui/view-model.ts';
import { readFileSync } from 'node:fs';
import { smallState, W } from './ui/fixtures.ts';

// The core's commands for its test library (tests/fixtures/commands.json: margin-core library/commands.rs's own text).
const COMMANDS = JSON.parse(readFileSync(new URL('./fixtures/commands.json', import.meta.url), 'utf8'));


// What Margin.app's core takes from the page, from its sources: the library's actions (library/actions.rs
// ACTION_NAMES) and the requests the session answers itself (session/ui.rs ui_request's own arms, QUIET).
const coreSource = (path: string) => readFileSync(new URL(`../app/shared/core/src/${path}`, import.meta.url), 'utf8');
const LIBRARY_ACTIONS = (() => {
  const rs = coreSource('library/actions.rs');
  const list = rs.slice(rs.indexOf('pub const ACTION_NAMES'), rs.indexOf('];', rs.indexOf('pub const ACTION_NAMES')));
  return new Set([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]));
})();
const SESSION_REQUESTS = (() => {
  const rs = coreSource('session/ui.rs');
  const fn = rs.slice(rs.indexOf('fn ui_request('), rs.indexOf('fn search_address('));
  const quiet = rs.slice(rs.indexOf('pub const QUIET'), rs.indexOf(';', rs.indexOf('pub const QUIET')));
  // (A private window's own: session/private.rs private_press.)
  const own = coreSource('session/private.rs');
  return new Set([...[...fn.matchAll(/"(\w+)"(?=[^\n]*=>)/g)].map((m) => m[1]), ...[...quiet.matchAll(/"(\w+)"/g)].map((m) => m[1]), ...[...own.matchAll(/^ +"(private\.\w+)" => /gm)].map((m) => m[1])]);
})();

const state = smallState();
const ctx = contextFromState(state, ['tab:12', 'go'], { menuIds: ['i0', 'i1'], colorIds: ['c0'] });
const ok = (name: string, arg: unknown) => checkAction(name, arg, ctx).ok;

test('arguments are checked against the state: open tabs (any window), spaces, folders, pins, archive, palette rows', () => {
  assert.equal(ok('tab.activate', 14), true);
  assert.equal(ok('tab.activate', 16), true, 'a tab in another window (the palette lists them)');
  assert.equal(ok('tab.activate', 99), false, 'not open');
  assert.equal(ok('tab.activate', '14'), false, 'a tab id is a number');
  assert.equal(ok('tab.close', 11), true);
  assert.equal(ok('tab.pin', 12), true);
  assert.equal(ok('tab.unpin', 'pa'), true, 'a pin\'s id');
  assert.equal(ok('tab.unpin', 11), false, 'not a tab id');
  assert.equal(ok('pin.open', 'pb'), true, 'a pin not open');
  assert.equal(ok('pin.open', 'zz'), false);
  assert.equal(ok('folder.toggle', 'f2'), true);
  assert.equal(ok('folder.toggle', 'f9'), false);
  assert.equal(ok('space.switch', 'work'), true);
  assert.equal(ok('space.switch', 'nope'), false);
  assert.equal(ok('space.switch', 'constructor'), false);
  assert.equal(ok('space.edit', 'side'), true);
  assert.equal(ok('tab.new', undefined), true);
  assert.equal(ok('tab.new', 'side'), true);
  assert.equal(ok('tab.new', 'gone'), false);
  assert.equal(ok('tab.moveToSpace', { tab: 14, space: 'work' }), true);
  assert.equal(ok('tab.moveToSpace', { tab: 99, space: 'work' }), false);
  assert.equal(ok('tab.moveToSpace', { tab: 14, space: 'work', also: 1 }), false);
  assert.equal(ok('archive.restore', 'ar2'), true);
  assert.equal(ok('archive.restore', 'ar9'), false);
  assert.equal(ok('palette.run', 'tab:12'), true);
  assert.equal(ok('palette.run', 'tab:13'), false, 'not a row on screen');
  assert.equal(ok('nav.back', undefined), true);
  assert.equal(ok('nav.back', 'x'), false);
  assert.equal(ok('window.close', {}), false);
  for (const name of ['window.close', 'window.minimize', 'window.minimise', 'window.fullscreen']) assert.equal(ok(name, undefined), true, name);
  assert.equal(ok('settings.open', null), true);
  assert.equal(ok('eval', 'x'), false);
  // No state: nothing exists.
  const none = contextFromState(null);
  assert.equal(checkAction('tab.activate', 14, none).ok, false);
  assert.equal(checkAction('space.switch', 'home', none).ok, false);
  // Prototype keys are never "open tabs".
  assert.equal(contextFromState({ tabs: Object.create({ 5: { id: 5 } }) }).hasTab(5), false);
});

test('every action has a way out, and every request one becomes is one Margin.app\'s core takes', () => {
  assert.ok(LIBRARY_ACTIONS.size > 50 && SESSION_REQUESTS.has('openLauncher') && SESSION_REQUESTS.has('updateSettings'), 'the core\'s lists read');
  // Each action is mapped (none falls to requestFor's `no mapping`; a throw on the bare argument is a mapping reached).
  for (const name of Object.keys(ACTIONS)) {
    let r: ActionRequest | null = null;
    try { r = requestFor(name, {}, { state, ui: { windowId: W } }); } catch {}
    assert.ok(!(r?.kind === 'none' && /no mapping/.test(r.reason)), `${name} has a way out`);
  }
  // The requests it sends, from its source (each `send('type', …)` and the history's fallbacks).
  const source = readFileSync(new URL('../app/shared/ui/actions.ts', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('export function requestFor('));
  const nav = /const NAV = \{([^}]*)\}/.exec(source)![1];
  const sent = new Set([...[...body.matchAll(/send\('(\w+)'/g)].map((m) => m[1]), ...[...nav.matchAll(/: '(\w+)'/g)].map((m) => m[1])]);
  assert.ok(sent.size > 40, 'the requests read');
  // The window's own full-screen button is the host's (Chrome's Margin full screen, an extension page's
  // `toggleFullscreen`, went with the hosted design).
  assert.ok(!sent.has('toggleFullscreen'));
  assert.deepEqual(requestFor('window.fullscreen', undefined, { state, ui: { windowId: W }, platform: {} }), { kind: 'host', name: 'window.fullscreen' });
  for (const type of sent) assert.ok(LIBRARY_ACTIONS.has(type) || SESSION_REQUESTS.has(type), `${type}: the core takes it`);
  // The palette's pick (ui/host-app.ts `picked`) and Settings' Clear what the command bar learned (settings-form.ts
  // runField): the core's own (session/ui.rs, then the library object's learned.rs).
  for (const type of ['palettePicked', 'paletteForget', 'newWindow']) assert.ok(SESSION_REQUESTS.has(type), `${type}: the core takes it`);
});

const ui = { windowId: W, sidebar: 'open' };
// A request as the tests read it: its fields looked at directly, whichever kind it is.
type Req = ActionRequest & { payload?: Record<string, any> };
type ReqOptions = Parameters<typeof requestFor>[2];
const req = (name: string, arg?: unknown, extra: Partial<ReqOptions> = {}) => requestFor(name, arg, { state, ui, ...extra }) as Req;

test('the mapping: each action becomes the request the background handles', () => {
  const send = (type: string, payload: Record<string, unknown>) => ({ kind: 'send', type, payload });
  assert.deepEqual(req('tab.activate', 14), send('activateTab', { tabId: 14 }));
  assert.deepEqual(req('tab.ask', 14), { kind: 'local', name: 'ask.toggle' });
  assert.deepEqual(req('tab.close', 14), send('closeTab', { tabId: 14 }));
  assert.deepEqual(req('tab.new', undefined), { kind: 'local', name: 'palette.open', arg: { newTab: true } }, 'Arcadia\'s + New Tab: the palette');
  assert.deepEqual(req('tab.new', 'side'), send('newTab', { windowId: W, spaceId: 'side' }));
  assert.deepEqual(req('tab.pin', 12), send('pinTab', { tabId: 12 }));
  assert.deepEqual(req('tab.unpin', 'pa'), send('unpin', { pinId: 'pa' }));
  assert.deepEqual(req('tab.moveToSpace', { tab: 14, space: 'work' }), send('moveTabToSpace', { tabId: 14, spaceId: 'work', windowId: W }));
  assert.deepEqual(req('pin.open', 'pb'), send('openPin', { pinId: 'pb', windowId: W }));
  assert.deepEqual(req('folder.toggle', 'f1'), send('setFolderOpen', { folderId: 'f1', open: false }));
  assert.deepEqual(req('folder.toggle', 'f2'), send('setFolderOpen', { folderId: 'f2', open: true }));
  assert.deepEqual(req('folder.new', undefined), send('createFolder', { windowId: W }));
  assert.deepEqual(req('space.switch', 'work'), send('setSpace', { windowId: W, spaceId: 'work' }));
  assert.deepEqual(req('space.new', undefined), send('createSpace', { windowId: W }));
  assert.deepEqual(req('space.edit', 'side'), { kind: 'local', name: 'space.edit', arg: 'side' });
  assert.deepEqual(req('today.clear', undefined), send('clearToday', { windowId: W }), 'the canvas designs\' Clear');
  assert.deepEqual(req('today.clear', 'work'), send('clearToday', { windowId: W, spaceId: 'work' }), 'a card of the Library\'s Spaces: that space\'s');
  assert.deepEqual(req('undo', undefined), send('undo', { windowId: W }));
  // The host first (the page's own history in pages); the background's handler for a host that has none (the app).
  assert.deepEqual(req('nav.back'), { kind: 'host', name: 'nav.back', fallback: { type: 'goBack', payload: { windowId: W } } });
  assert.deepEqual(req('nav.forward'), { kind: 'host', name: 'nav.forward', fallback: { type: 'goForward', payload: { windowId: W } } });
  assert.deepEqual(req('nav.reload'), { kind: 'host', name: 'nav.reload', fallback: { type: 'reload', payload: { windowId: W } } });
  assert.deepEqual(req('nav.stop'), { kind: 'host', name: 'nav.stop', fallback: { type: 'stop', payload: { windowId: W } } });
  assert.deepEqual(req('nav.reloadOrStop'), req('nav.reload'), 'nothing loading (the runtime makes it nav.stop while something is)');
  for (const name of ['window.close', 'window.minimize', 'window.fullscreen']) assert.deepEqual(req(name), { kind: 'host', name });
  assert.deepEqual(req('window.minimise'), { kind: 'host', name: 'window.minimize' }, 'its name until 2026-12-28: a theme that says it keeps working');
  assert.deepEqual(req('window.new'), send('newWindow', { windowId: W, fromWindowId: W }), 'the command bar\'s New Window: as ⌘N');
  assert.deepEqual(req('palette.open'), { kind: 'local', name: 'palette.open' });
  assert.deepEqual(req('palette.close'), { kind: 'local', name: 'palette.close' });
  assert.deepEqual(req('sidebar.toggle'), send('updateSettings', { patch: { sidebarPinnedOpen: true } }));
  assert.deepEqual(req('sidebar.toggle', undefined, { state: { ...state, settings: { sidebarPinnedOpen: true } } }), send('updateSettings', { patch: { sidebarPinnedOpen: false } }));
  assert.deepEqual(req('archive.open'), send('openLauncher', { windowId: W }));
  assert.deepEqual(req('settings.open'), send('openLauncher', { windowId: W, settings: true }));
  assert.deepEqual(req('archive.restore', 'ar1'), send('restoreArchive', { archiveId: 'ar1', windowId: W }));
  assert.deepEqual(req('archive.remove', 'ar1'), send('removeArchive', { archiveId: 'ar1' }));
  assert.deepEqual(req('archive.clear', undefined), send('removeArchive', { all: true }));
  // A space's new place: the whole order, before the one named or last.
  const order = state.spaces.map((s: { id: string }) => s.id), [first, second] = order;
  assert.deepEqual(req('space.move', { space: second, before: first }), send('orderSpaces', { spaceIds: [second, first, ...order.slice(2)] }));
  assert.deepEqual(req('space.move', { space: first, before: null }), send('orderSpaces', { spaceIds: [...order.slice(1), first] }));
});

test('the mapping: with the sidebar open over the page (peek), a switch keeps it open on the next page', () => {
  const peek = { ui: { windowId: W, sidebar: 'peek' } };
  assert.deepEqual(req('tab.activate', 14, peek).payload, { tabId: 14, show: true });
  assert.deepEqual(req('tab.close', 14, peek).payload, { tabId: 14, show: true });
  assert.deepEqual(req('pin.open', 'pa', peek).payload, { pinId: 'pa', windowId: W, show: true });
  assert.deepEqual(req('space.switch', 'work', peek).payload, { windowId: W, spaceId: 'work', show: true });
  assert.deepEqual(req('tab.pin', 12, peek).payload, { tabId: 12 }, 'not for what shows no other page');
});

test('the command bar offers up to three individual settings outside a site or Actions search', () => {
  const settings = (query: string, site?: string) =>
    paletteItems(state, { windowId: W, palette: { open: true, query, site } }, { os: 'mac', app: true, features: { appSearch: true } })
      .filter(item => item.id.startsWith('setting:'));
  const [first] = settings('where did my tab go');
  assert.equal(first.id, 'setting:archiveAfterHours');
  assert.deepEqual(first.action.run, [{ name: 'settings.show', arg: { id: 'archiveAfterHours' } }]);
  assert.ok(settings('tab').length <= 3);
  for (const site of ['actions', 'news.example']) assert.deepEqual(settings('tab', site), []);
  assert.deepEqual(settings('ta'), []);
});

test('palette.run: the row\'s own request, as shared/search.ts made it', () => {
  const pui = { windowId: W, tabId: null, palette: { open: true, query: '' } };
  const items = paletteItems(state, pui, {});
  const row = (id: string) => items.find((i) => i.id === id);
  const run = (id: string, extra: Partial<ReqOptions> = {}) => req('palette.run', id, { row: row(id), ...extra });
  assert.deepEqual(run('tab:12'), { kind: 'send', type: 'activateTab', payload: { tabId: 12 } });
  assert.deepEqual(run('tab:12', { ui: { windowId: W, sidebar: 'peek' } }).payload, { tabId: 12, show: true });
  const typed = paletteItems(state, { ...pui, palette: { open: true, query: 'example.org' } }, {});
  assert.deepEqual(req('palette.run', 'go', { row: typed.find((i) => i.id === 'go') }), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://example.org' } });
  const inNewTab = paletteItems(state, { ...pui, inNewTab: true, palette: { open: true, query: 'cats and dogs' } }, {});
  assert.deepEqual(req('palette.run', 'go', { row: inNewTab.find((i) => i.id === 'go') }), { kind: 'local', name: 'palette.search', arg: { local: 'search', query: 'cats and dogs' } });
  assert.equal(req('palette.run', 'tab:999', { row: undefined }).kind, 'none');
  // Every request a row can make is one Margin.app's core takes (the copy's own handlers of them went in the TS copy's retirement).
  for (const item of [...items, ...typed]) if (!item.action.local) assert.ok(LIBRARY_ACTIONS.has(item.action.type) || SESSION_REQUESTS.has(item.action.type), `${item.action.type}: the core takes it`);
  // A command: its steps, run by the runtime as Margin's own actions (palette.command); greyed, nothing.
  const said = { ...state, commands: COMMANDS };
  const cmds = paletteItems(said, { ...pui, palette: { open: true, query: 'toggle sidebar', site: 'actions' } }, {});
  assert.deepEqual(req('palette.run', 'cmd:toggle-sidebar', { row: cmds.find((i) => i.id === 'cmd:toggle-sidebar') }), { kind: 'local', name: 'palette.command', arg: [{ name: 'sidebar.toggle', arg: undefined }] });
  const greyed = paletteItems(said, { ...pui, palette: { open: true, query: 'flip', site: 'actions' } }, {}).find((i) => i.id === 'cmd:flip-split');
  assert.deepEqual(req('palette.run', 'cmd:flip-split', { row: greyed }), { kind: 'none', reason: 'palette.run: not available now' });
});

test('every command the core has maps to the UI\'s actions, each one a request the core takes or one the UI does', () => {
  // Every catalogue entry (margin-core library/commands.rs CATALOGUE) and every step of every command it makes for
  // the fixture's library (tests/fixtures/commands.json, the core's own text).
  const rs = coreSource('library/commands.rs');
  const catalogue = rs.slice(rs.indexOf('pub const CATALOGUE'), rs.indexOf('];', rs.indexOf('pub const CATALOGUE')));
  const ids = [...catalogue.matchAll(/spec\(\s*"([a-z-]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 35, `the catalogue read: ${ids.length}`);
  const said = COMMANDS.list as { id: string, command: string, run: [string, unknown][] }[];
  for (const id of ids) assert.ok(said.some((c) => c.command === id) || ['unpin', 'unfavorite'].includes(id), `${id}: in the fixture (or its pair)`);
  // The steps the core writes anywhere (its source: each `("action.name", …)`), and the fixture's.
  const fn = rs.slice(rs.indexOf('pub fn commands('), rs.indexOf('fn part_json('));
  const written = new Set([...fn.matchAll(/\("([a-z]+\.[A-Za-z]+)",/g)].map((m) => m[1]));
  for (const c of said) for (const [name] of c.run) written.add(name);
  assert.ok(written.size > 25, `the steps read: ${[...written]}`);
  // (A state where the fixture's items, spaces, folders, split and row 7 exist.)
  const anything = { hasTab: () => true, hasSpace: () => true, hasFolder: () => true, hasPin: () => true, hasFavorite: () => true, hasSplit: () => true, hasRule: () => true, hasArchived: () => true, hasPaletteRow: () => true };
  const LOCAL_RUN = new Set(['activity.history', 'activity.media', 'activity.downloads', 'boost.gallery', 'boost.open', 'easel.new', 'easel.open', 'split.new', 'tab.rename', 'pin.rename', 'favorite.rename', 'tab.copyUrl', 'quickTab.open', 'pip.open', 'newSpace.open', 'library.open', 'library.section', 'settings.category']);
  const HOST_RUN = new Set(['window.close', 'window.fullscreen', 'nav.reload', 'nav.back', 'nav.forward']);
  for (const name of written) {
    assert.ok(Object.hasOwn(ACTIONS, name), `${name}: one of the UI's actions`);
    const step = said.flatMap((c) => c.run).find(([n]) => n === name);
    const arg = step ? step[1] ?? undefined : ACTIONS[name as keyof typeof ACTIONS] === 'none' ? undefined : 7;
    if (step) assert.equal(checkAction(name, arg, anything).ok, true, `${name} ${JSON.stringify(arg)}: its argument as the action takes it`);
    const r = requestFor(name, arg, { state, ui: { windowId: W, toolbar: { theme: 'luna', shown: true } } }) as Req;
    if (r.kind === 'send') assert.ok(LIBRARY_ACTIONS.has(r.type) || SESSION_REQUESTS.has(r.type), `${name} → ${r.type}: the core takes it`);
    else if (r.kind === 'host') assert.ok(HOST_RUN.has(name), `${name}: the app's window does it`);
    else assert.ok(r.kind === 'local' && LOCAL_RUN.has(name), `${name}: ${JSON.stringify(r)}`);
  }
});

test('two-value actions: exactly their fields, each checked against the state', () => {
  assert.equal(ok('tab.nest', { tab: 14, nextTo: 12 }), true);
  assert.equal(ok('tab.nest', { tab: 14, nextTo: 99 }), false);
  assert.equal(ok('tab.move', { tab: 14, nextTo: 12, side: 'before' }), true);
  assert.equal(ok('tab.move', { tab: 14, nextTo: 12, side: 'above' }), false, 'a side is before or after');
  assert.equal(ok('tab.move', { tab: 14, nextTo: 99, side: 'after' }), false, 'next to an open tab');
  assert.equal(ok('tab.pinAt', { tab: 14, folder: 'f1', before: 'pb' }), true);
  assert.equal(ok('tab.pinAt', { tab: 14, folder: null, before: null }), true, 'the end of the top level');
  assert.equal(ok('tab.pinAt', { tab: 14, folder: null, before: 'f2' }), true, 'before a folder');
  assert.equal(ok('tab.pinAt', { tab: 14, folder: 'f9', before: null }), false);
  assert.equal(ok('tab.pinAt', { tab: 14, folder: null }), false, 'every field, even a null one');
  assert.equal(ok('pin.move', { pin: 'pa', folder: 'f2', before: null }), true);
  assert.equal(ok('pin.move', { pin: 'zz', folder: 'f2', before: null }), false);
  assert.equal(ok('folder.move', { folder: 'f2', before: 'pd' }), true);
  assert.equal(ok('folder.setName', { folder: 'f1', name: 'Reading list' }), true);
  assert.equal(ok('folder.setName', { folder: 'f1', name: 'x'.repeat(41) }), false, 'at most 40 characters');
  assert.equal(ok('folder.setName', { folder: 'f1', name: 'a\u0000b' }), false, 'no control characters');
  assert.equal(ok('space.setName', { space: 'work', name: 'Deeper Work' }), true);
  assert.equal(ok('space.update', { space: 'work', name: 'W', emoji: '🧠', color: '#00b894', theme: null, painted: null }), true);
  assert.equal(ok('space.update', { space: 'work', name: 'W', emoji: '🧠', color: null, theme: null, painted: null }), true, 'no color: the space keeps its own');
  assert.equal(ok('space.update', { space: 'work', name: 'W', emoji: '🧠', color: 'url(x)', theme: null, painted: null }), false, 'a color is #rgb or #rrggbb');
  assert.equal(ok('space.update', { space: 'work', name: 'W', emoji: '🧠'.repeat(9), color: '#000', theme: null, painted: null }), false);
  assert.equal(ok('space.update', { space: 'work', name: 'W', emoji: '🧠', color: '#000', painted: null }), false, 'its theme too, null for none');
  assert.equal(ok('space.update', { space: 'work', name: 'W', emoji: '🧠', color: '#000', theme: null, painted: 'no' }), false);
  // A space's theme (2026-11-20): one Margin has (built in or imported), or null (none: the profile's).
  const themed = contextFromState(state, [], { themeIds: ['arcadia', 'pixel', 'my-theme'] });
  assert.equal(checkAction('space.update', { space: 'work', name: 'W', emoji: '🧠', color: null, theme: 'pixel', painted: null }, themed).ok, true);
  assert.equal(checkAction('space.update', { space: 'work', name: 'W', emoji: '🧠', color: null, theme: 'gone', painted: null }, themed).ok, false, 'not a theme Margin has');
  assert.equal(checkAction('space.setTheme', { space: 'work', theme: 'my-theme' }, themed).ok, true, 'an imported one');
  assert.equal(checkAction('space.setTheme', { space: 'work', theme: null }, themed).ok, true, 'none: the profile\'s');
  assert.equal(checkAction('space.setTheme', { space: 'nope', theme: 'pixel' }, themed).ok, false, 'a space there');
  assert.equal(checkAction('space.setTheme', { space: 'work', theme: 'Pixel!' }, themed).ok, false);
  assert.equal(checkAction('editor.theme', 'pixel', themed).ok, true);
  assert.equal(checkAction('editor.theme', 'gone', themed).ok, false);
  assert.equal(checkAction('editor.theme', 'pixel', contextFromState(state)).ok, false, 'no themes said: none');
  assert.equal(ok('tab.moveToSpace', Object.assign(Object.create({ evil: 1 }), { tab: 14, space: 'work' })), false, 'a plain object only');
  assert.equal(ok('tab.move', [14, 12, 'before']), false);
});

test('menu items, swatches and menus a button opens are checked too', () => {
  assert.equal(ok('menu.run', 'i1'), true);
  assert.equal(ok('menu.run', 'i7'), false, 'not an item of the open menu');
  assert.equal(ok('editor.color', 'c0'), true);
  assert.equal(ok('editor.color', 'c9'), false);
  assert.equal(ok('menu.open', 'add'), true);
  assert.equal(ok('menu.open', 'space'), true, 'the space in front\'s menu (Arc\'s ••• beside its name)');
  assert.equal(ok('menu.open', 'tab'), true, 'the one of the item in front');
  assert.equal(ok('menu.open', 'other'), false);
  assert.equal(ok('folder.rename', 'f1'), true);
  assert.equal(ok('folder.delete', 'f9'), false);
  assert.equal(ok('space.delete', 'side'), true);
  assert.equal(checkAction('menu.run', 'i0', contextFromState(state)).ok, false, 'no menu open: no items');
});

test('only behaviors and menus run two-value actions and space.delete; a theme\'s click never does', () => {
  assert.deepEqual([...BEHAVIOR_ONLY].sort(), ['archive.clear', 'editor.profile', 'favorite.addAt', 'favorite.addPinAt', 'favorite.move', 'favorite.pinAt', 'favorite.setTitle', 'favorite.toTabsAt', 'folder.move', 'folder.moveToSpace', 'folder.nest', 'folder.setIcon', 'folder.setName', 'newSpace.profile', 'pin.move', 'pin.moveToSpace', 'pin.setTitle', 'pin.toTabsAt', 'settings.show', 'space.delete', 'space.move', 'space.setBackground', 'space.setName', 'space.setProfile', 'space.setTheme', 'space.update', 'split.arrange', 'split.drop', 'split.dropFavorite', 'split.dropPin', 'split.resize', 'split.swapPanes', 'tab.ask', 'tab.move', 'tab.moveToSpace', 'tab.nest', 'tab.pinAt', 'tab.setTitle']);
  // (The runtime refuses these from a theme's click before any check: tests/theme/browser.test.ts.)
  assert.equal(checkAction('tab.moveToSpace', { tab: 14, space: 'work' }, ctx).ok, true, 'a good move, still only Margin\'s');
  assert.equal(BEHAVIOR_ONLY.has('folder.delete'), false, 'a folder\'s pins stay: a button may delete it');
  assert.equal(checkAction('folder.delete', 'f1', ctx).ok, true);
});

test('the mapping: the behaviors\' and menus\' actions become the requests today\'s sidebar sends', () => {
  const send = (type: string, payload: Record<string, unknown>) => ({ kind: 'send', type, payload });
  const hint = { url: 'https://mail.example/', index: 1, title: 'Mail', from: state.openTabsBy };
  assert.deepEqual(req('tab.nest', { tab: 14, nextTo: 12 }), send('moveTab', { tabId: 14, nextTo: 12, side: 'after', nest: true }));
  assert.deepEqual(req('tab.move', { tab: 14, nextTo: 12, side: 'after' }), send('moveTab', { tabId: 14, nextTo: 12, side: 'after', nextToHint: hint }), 'with the address and place of the tab it goes next to');
  assert.deepEqual(req('tab.pinAt', { tab: 14, folder: 'f1', before: 'pb' }), send('pinTab', { tabId: 14, folderId: 'f1', beforeId: 'pb' }));
  assert.deepEqual(req('pin.move', { pin: 'pa', folder: null, before: 'pd' }), send('movePin', { pinId: 'pa', folderId: null, beforeId: 'pd' }));
  assert.deepEqual(req('pin.moveToSpace', { pin: 'pa', space: 'work' }), send('moveToSpace', { pinId: 'pa', spaceId: 'work', windowId: W }));
  assert.deepEqual(req('folder.moveToSpace', { folder: 'f1', space: 'work' }), send('moveToSpace', { folderId: 'f1', spaceId: 'work', windowId: W }));
  assert.deepEqual(req('pin.toTabsAt', { pin: 'pa', nextTo: 14, side: 'before' }), send('unpin', { pinId: 'pa', keep: true, nextTo: 14, side: 'before' }), 'dropped between two of the tabs');
  assert.deepEqual(req('pin.toTabs', 'pa'), send('unpin', { pinId: 'pa', keep: true }), 'one that isn\'t open is a tab all the same');
  assert.deepEqual(req('folder.move', { folder: 'f2', before: null }), send('moveFolder', { folderId: 'f2', beforeId: null }));
  assert.deepEqual(req('folder.newWithTab', 14), send('createFolder', { windowId: W, tabId: 14 }));
  assert.deepEqual(req('folder.newWithPin', 'pa'), send('createFolder', { windowId: W, pinIds: ['pa'] }));
  assert.deepEqual(req('folder.setName', { folder: 'f1', name: 'Later' }), send('renameFolder', { folderId: 'f1', name: 'Later' }));
  assert.deepEqual(req('folder.delete', 'f1'), send('deleteFolder', { folderId: 'f1' }));
  assert.deepEqual(req('space.setName', { space: 'work', name: 'Deeper' }), send('renameSpace', { spaceId: 'work', name: 'Deeper' }));
  assert.deepEqual(req('space.update', { space: 'work', name: 'W', emoji: '🧠', color: '#00b894', theme: 'pixel', painted: null }), send('renameSpace', { spaceId: 'work', name: 'W', emoji: '🧠', color: '#00b894', theme: 'pixel' }));
  assert.deepEqual(req('space.update', { space: 'work', name: 'W', emoji: '🧠', color: '#00b894', theme: null, painted: null }), send('renameSpace', { spaceId: 'work', name: 'W', emoji: '🧠', color: '#00b894', theme: null }), 'none: the profile\'s');
  assert.deepEqual(req('space.update', { space: 'work', name: 'W', emoji: '🧠', color: '#00b894', theme: null, painted: false }), send('renameSpace', { spaceId: 'work', name: 'W', emoji: '🧠', color: '#00b894', theme: null, painted: false }), 'a color picked for the space itself');
  assert.deepEqual(req('space.setTheme', { space: 'work', theme: 'pixel' }), send('setSpaceTheme', { spaceId: 'work', theme: 'pixel' }));
  assert.deepEqual(req('space.setProfile', { space: 'work', profile: 's-1' }), send('setSpaceProfile', { spaceId: 'work', profile: 's-1' }));
  assert.deepEqual(req('space.delete', 'side'), send('deleteSpace', { spaceId: 'side' }));
  for (const name of ['folder.rename', 'space.rename', 'menu.run', 'editor.color', 'editor.theme', 'newSpace.color', 'space.icon', 'space.askDelete']) assert.equal(req(name, 'x').kind, 'local', name);
  for (const name of ['menu.close', 'editor.save', 'editor.cancel', 'editor.delete']) assert.deepEqual(req(name), { kind: 'local', name });
});

test('notices and prompts: a button of the one shown, checked by its id; closing; the launcher\'s "Show all" (all the UI\'s own)', () => {
  const c = contextFromState(state, [], { noticeIds: ['go', 'no'], promptIds: ['ok'] });
  assert.deepEqual(checkAction('notice.run', 'go', c), { ok: true });
  assert.equal(checkAction('notice.run', 'ok', c).ok, false, 'a prompt\'s button isn\'t the notice\'s');
  assert.equal(checkAction('notice.run', 'gone', contextFromState(state)).ok, false, 'no notice shown: nothing to run');
  assert.deepEqual(checkAction('prompt.run', 'ok', c), { ok: true });
  assert.equal(checkAction('prompt.run', '__proto__', c).ok, false);
  for (const name of ['notice.close', 'prompt.close', 'launcher.more']) {
    assert.deepEqual(checkAction(name, undefined, c), { ok: true });
    assert.equal(checkAction(name, 'x', c).ok, false);
  }
  for (const [name, arg] of [['notice.run', 'go'], ['notice.close', undefined], ['prompt.run', 'ok'], ['prompt.close', undefined], ['launcher.more', undefined]] as [string, string | undefined][]) {
    assert.deepEqual(requestFor(name, arg, { state, ui: { windowId: W } }), arg === undefined ? { kind: 'local', name } : { kind: 'local', name, arg });
    assert.equal(BEHAVIOR_ONLY.has(name), false, 'a theme\'s button runs them');
  }
});
