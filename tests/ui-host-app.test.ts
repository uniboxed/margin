// Margin.app's host adapter (app/shared/ui/host-app.ts) against a stand-in
// for the app's bridge, and the app's overlay page build (dist/app, from
// app/shared/host/). The app's own end is tested in Swift: npm run test:app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyChanges, chromeRects, clipPathBox, cornerFill, createAppHost, hitRects, modeOf, sidebarFixed, splitShadows, type HitStyle } from '../app/shared/ui/host-app.ts';
import { toStorage } from '../extension/shared/stored.ts';
import { pageTranslation } from '../app/shared/ui/host.ts';
import { toolbarInk } from '../app/shared/ui/toolbar-tint.ts';
import { contrast, hexToRgb } from '../app/shared/ui/color.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { APP_FILES, BUILTIN_THEMES, PICTURES_DIR, buildApp, builtinThemeFile, cleanThemeFile } from '../scripts/build.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { cleanTheme } from '../app/shared/ui/theme-loader.ts';
import { smallState, W } from './ui/fixtures.ts';
import type { State } from '../types/margin.d.ts';
import { tick } from './support/wait.ts';
import { MAC, PAGE_BROWSERS, WINDOWS } from './support/app-platform.ts';

// The state as pages read it (shared/stored.ts fromStorage): the stored state, and whose its tabs are.
type PageState = State & { openTabsBy: { origin: string, since: number, synced: boolean } | null };

const root = fileURLToPath(new URL('../', import.meta.url));

// The stored values as a copy sends them in its snapshot.
function stored(state: Parameters<typeof toStorage>[0] = smallState()) {
  const keys = ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'];
  return toStorage(state, keys, { origin: 'safari-web-extension://margin', since: 1, synced: true });
}

// The app's side of the bridge: every post recorded, `send` answered.
// (The posts: Margin's own messages, any as the link's are.)
function bridge(answer = (body: Record<string, any>) => JSON.stringify({ ok: true, result: { echoed: body.type } })) {
  const posts: Record<string, any>[] = [];
  return {
    posts,
    post: async (op: string, body: Record<string, any> = {}) => {
      posts.push({ op, ...body });
      return op === 'send' ? answer(body) : null;
    },
  };
}

const hello = (extra = {}) => ({ windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', platform: MAC, state: stored(), windows: [{ windowId: W, state: 'fullscreen', focused: true }], theme: null, ...extra });

test('Ask follows the front row, including a private window as it opens', () => {
  const state = (active: boolean) => ({ ...stored(), private: [{ id: 'private-1', private: true, active }] });
  const app = createAppHost({ hello: hello({ host: 'app-window', state: state(true) }), post: bridge().post });
  assert.equal(app.platform.features?.ask, false);
  app.receive({ type: 'state', state: state(false) });
  assert.equal(app.platform.features?.ask, true);
  app.receive({ type: 'state', state: state(true) });
  assert.equal(app.platform.features?.ask, false);
});

test('the themes made here: beside the settings in each state, none when a state says none', () => {
  const made = (id: string) => ({ id, name: 'Rainy Evening', base: 'arcadia', at: 1 });
  const host = createAppHost({ hello: hello({ state: { ...stored(), madeThemes: [made('made-aaaaaaaa')] } }), post: bridge().post });
  const now = () => (host.platform.features as any).madeThemes.map((t: any) => t.id);
  assert.deepEqual(now(), ['made-aaaaaaaa']);
  host.receive({ type: 'state', state: { ...stored(), madeThemes: [made('made-aaaaaaaa'), made('made-bbbbbbbb')] } });
  assert.deepEqual(now(), ['made-aaaaaaaa', 'made-bbbbbbbb']);
  host.receive({ type: 'changes', changes: { madeThemes: { newValue: [made('made-bbbbbbbb')] } } });
  assert.deepEqual(now(), ['made-bbbbbbbb'], 'an updated list on its own');
  host.receive({ type: 'state', state: stored() });
  assert.deepEqual(now(), [], 'the last one deleted');
});

test('the app host: the state from the hello, in the pages\' shape, drawable', () => {
  const b = bridge();
  const host = createAppHost({ hello: hello(), post: b.post });
  const state = host.getState() as PageState; // the hello's whole state, as pages read it
  assert.equal(host.windowId, W);
  assert.equal(host.tabId, null);
  assert.equal(host.mode, 'fullscreen');
  const { features: { pageToolbar, ...features }, ...platform } = host.platform;
  assert.deepEqual(platform, { browser: 'safari', os: 'mac', app: true, browsers: PAGE_BROWSERS });
  // What Settings offers: the build's profile (Safari's in dist/app), as the new-tab page gave it.
  assert.deepEqual(Object.keys(features).sort(), ['addOns', 'appDock', 'appSearch', 'ask', 'bareCards', 'blockGestures', 'briefAi', 'browserChoice', 'defaultBrowser', 'easelFiles', 'fillsPanes', 'firstStart', 'haptics', 'history', 'importThemes', 'importing', 'liveResize', 'madeThemes', 'mediaFolders', 'nestedTabs', 'newSplit', 'newTabHint', 'openAtSignIn', 'pip', 'privateWindows', 'quickWindows', 'saveMemory', 'search', 'shortcuts', 'sleepTabs', 'spaceThemes', 'spaceTransitions', 'splitPanes', 'themeChanges', 'themeScheme', 'themeStore', 'updates', 'userThemes', 'windowLook']);
  assert.equal(features.shortcuts, null, 'no shortcut defaults said in this hello: none (the core says them: tests/shortcut-defaults.test.ts)');
  assert.equal(features.addOns, false);
  assert.equal(createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features.addOns, false);
  assert.equal(features.nestedTabs, false);
  assert.equal(createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features.nestedTabs, true);
  assert.equal(features.haptics, false, 'a browser\'s overlay plays no haptics (Edit Theme Color\'s ticks)');
  assert.equal((createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features as any).haptics, true, 'Margin.app\'s own window on the Mac does');
  assert.equal(features.fillsPanes, false, 'a browser fills no pane beside an app\'s window itself');
  assert.equal((createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features as any).fillsPanes, true, 'Margin.app\'s own window on the Mac does');
  assert.equal(features.appDock, false, 'a browser\'s overlay offers no Settings › Apps');
  assert.equal(features.quickWindows, false, 'a browser\'s overlay offers no quick windows switch');
  assert.equal((createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features as any).quickWindows, true, 'Margin.app\'s own window on the Mac does');
  assert.equal(features.privateWindows, false, 'a browser\'s overlay opens no private window inside Margin');
  assert.equal((createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features as any).privateWindows, true, 'Margin.app\'s own window on the Mac does');
  assert.equal(features.history, false, 'a browser\'s overlay keeps no history (Margin.app\'s own window does)');
  assert.equal((createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features as any).appDock, true, 'Margin.app\'s own window on the Mac does');
  assert.equal(features.saveMemory, false, 'a browser\'s overlay offers no "Use less memory" (its pages are the browser\'s)');
  assert.equal((createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features as any).saveMemory, true, 'Margin.app\'s own window on the Mac does');
  assert.equal(features.openAtSignIn, false, 'a browser overlay cannot register the app at sign-in');
  assert.equal(createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features.openAtSignIn, true, 'the Mac app can register at sign-in');
  assert.equal(features.splitPanes, false, 'a browser\'s overlay lays out no split panes (no Settings › Apps split option)');
  assert.equal((createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features as any).splitPanes, true, 'Margin.app\'s own window does');
  assert.equal(pageToolbar, false, 'a browser overlay leaves its toolbar to the browser');
  assert.equal(createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features.pageToolbar, true);
  assert.equal(createAppHost({ hello: hello({ host: 'app-window', platform: WINDOWS }), post: b.post }).platform.features.pageToolbar, false);
  // What the app doesn't say it can do isn't offered, whatever its OS (margin-core page/features.rs).
  const windows = createAppHost({ hello: hello({ host: 'app-window', platform: WINDOWS }), post: b.post });
  assert.deepEqual([windows.platform.features.openAtSignIn, windows.platform.features.defaultBrowser, windows.platform.features.pip, windows.themeStore, windows.windowHover], [true, true, false, false, false]);
  assert.equal(createAppHost({ hello: hello({ host: 'app-window', platform: { ...MAC, features: undefined } }), post: b.post }).platform.features.pip, false);
  assert.equal(features.spaceThemes, false, 'a browser\'s overlay draws its profile\'s theme');
  assert.equal((createAppHost({ hello: hello({ host: 'app-window' }), post: b.post }).platform.features as any).spaceThemes, true, 'Margin.app\'s own window draws each space\'s');
  assert.equal(features.importThemes, true, 'Margin.app imports themes');
  assert.deepEqual(features.userThemes, [], 'none imported in this hello');
  assert.equal(state.tabs[13].title, 'Docs');
  assert.equal(state.activeSpaceByWindow[W], 'home');
  assert.deepEqual(state.openTabsBy, { origin: 'safari-web-extension://margin', since: 1, synced: true });
  const vm = buildViewModel({ state, ui: { windowId: W, mode: host.mode }, platform: host.platform });
  assert.equal(vm.space.name, 'Home');
});

test("the app host: the app's OS from its hello, the Mac's when it says none", () => {
  const os = (platform: Record<string, unknown>) => createAppHost({ hello: hello({ platform }), post: bridge().post }).platform.os;
  assert.equal(os({ browser: 'edge', os: 'windows', app: true }), 'win', 'Margin for Windows');
  assert.equal(os({ browser: 'chrome', os: 'linux', app: true }), 'linux', 'another OS by its own name, never the Mac');
  assert.equal(os({ browser: 'safari', os: 'mac', app: true }), 'mac');
  assert.equal(os({ browser: 'safari', app: true }), 'mac', 'an older Margin.app');
  assert.equal(os({ browser: 'chrome', os: '<b>', app: true }), 'mac', 'only a word');
});

test('the app host: no state yet, then a snapshot; changes and icons as diffs; each drawn', () => {
  const host = createAppHost({ hello: hello({ state: null }), post: bridge().post });
  assert.equal(host.getState(), null);
  const drawn = [];
  host.onState((s) => drawn.push(s));
  host.receive({ type: 'state', state: stored(), windows: [{ windowId: W, state: 'fullscreen' }] });
  assert.equal(drawn.length, 1);
  const open = structuredClone(stored().openTabs);
  open.tabs[12].title = 'Inbox (3)';
  host.receive({ type: 'changes', changes: { openTabs: { newValue: open }, archive: {} }, favicons: { set: { 'https://new.example': { data: 'data:image/png;base64,AA==' } }, del: ['https://mail.example'] } });
  const state = host.getState() as PageState; // the snapshot's, as pages read it
  assert.equal(drawn.length, 2);
  assert.equal(state.tabs[12].title, 'Inbox (3)');
  assert.equal(state.archive, undefined, 'a key removed');
  assert.ok(state.favicons['https://new.example']);
  assert.equal(state.favicons['https://mail.example'], undefined);
  assert.ok(state.favicons['https://docs.example'], 'the other icons kept');
});

test('the app host: a window list changes the mode, and only then draws', () => {
  const host = createAppHost({ hello: hello(), post: bridge().post });
  const drawn: (typeof host.mode)[] = [];
  host.onState(() => drawn.push(host.mode));
  host.receive({ type: 'windows', list: [{ windowId: W, state: 'fullscreen', focused: false }] });
  assert.deepEqual(drawn, []);
  host.receive({ type: 'windows', list: [{ windowId: W, state: 'normal' }] });
  assert.deepEqual(drawn, ['windowed']);
  assert.equal(modeOf({ state: 'fullscreen' }), 'fullscreen');
  assert.equal(modeOf({ state: 'maximized' }), 'windowed');
});

test('the app host: requests go to the app for this window, with a tab\'s hint; answers and failures', async () => {
  const b = bridge((body) => (body.type === 'fails' ? JSON.stringify({ ok: false, error: 'nope' }) : body.type === 'stale' ? JSON.stringify({ ok: false, stale: true }) : JSON.stringify({ ok: true, result: { echoed: body.type } })));
  const warned = [];
  const host = createAppHost({ hello: hello(), post: b.post, warn: (...a) => warned.push(a) });
  assert.deepEqual(await host.send('activateTab', { tabId: 12 }), { echoed: 'activateTab' });
  assert.deepEqual(b.posts[0], { op: 'send', type: 'activateTab', payload: { tabId: 12, hint: { url: 'https://mail.example/', index: 1, title: 'Mail', from: { origin: 'safari-web-extension://margin', since: 1, synced: true } } } });
  assert.equal(await host.send('fails'), undefined);
  assert.equal(await host.send('stale'), undefined);
  assert.equal(warned.length, 1, 'a refusal is noted, a stale copy is not');
  const broken = createAppHost({ hello: hello(), post: async () => { throw new Error('no app'); }, warn: () => {} });
  assert.equal(await broken.send('x'), undefined);
});

test('only the latest suggestions and history update the palette after retyping the same text; one draw for the answers of one frame', async () => {
  const pending: ((reply: any) => void)[] = [];
  const frames: (() => void)[] = [];
  const host = createAppHost({ hello: hello({ host: 'app-window' }), post: async () => new Promise(resolve => pending.push(resolve)), frame: (cb) => { frames.push(cb); } });
  const updates: (string | undefined)[] = [];
  host.onState((_, only) => updates.push(only));
  for (const q of ['git', 'gi', 'git']) {
    host.suggest!(q);
    host.searchHistory!(q);
  }
  const reply = (i: number, title: string) => {
    const engine = { id: 'google', name: 'Google' };
    const row = { title, url: 'https://' + title + '.example/', key: 'hist:00000000000000a' + i, visits: 1, last: Date.now(), searchPage: false };
    pending[i]({ ok: true, result: { query: 'git', items: [title], engine } });
    pending[i + 1]({ ok: true, result: { query: 'git', rows: [row] } });
  };
  reply(4, 'new');
  await tick();
  reply(2, 'middle');
  reply(0, 'old');
  await tick();
  assert.deepEqual(updates, [], 'the next frame');
  for (const next of frames.splice(0)) next();
  assert.deepEqual(updates, ['palette']);
  assert.deepEqual(host.getState()!.search.items, ['new']);
  assert.deepEqual(host.getState()!.history.rows.map((r: { title: string }) => r.title), ['new']);
  host.destroy();
});

test('the app host: layout reports go to the app once per change; what only the app does', async () => {
  const b = bridge();
  const host = createAppHost({ hello: hello(), post: b.post });
  const g = { insets: { left: 260, top: 8, right: 8, bottom: 8 }, radius: 6, radii: [6, 6, 6, 6], outer: { left: 260, top: 8, right: 8, bottom: 8, radius: 6 }, container: { width: 1280, height: 800 } };
  host.reportLayout(g);
  host.reportLayout({ ...g });
  host.reportLayout({ ...g, insets: { ...g.insets, left: 300 } });
  assert.deepEqual(b.posts.filter((p) => p.op === 'layout').map((p) => p.geometry.insets.left), [260, 300]);
  assert.equal(host.layout!.insets.left, 300); // reported just above
  assert.equal(host.perform('window.fullscreen'), true);
  assert.equal(b.posts.at(-1)!.op, 'perform'); // one just posted
  assert.equal(host.perform('nav.back'), false, 'history goes to the copy');
  assert.equal(host.perform('window.close'), false);
  assert.equal(host.perform('window.minimize'), false, 'over a browser\'s page: the browser\'s own');
  assert.equal(host.perform('notice', { id: 'n', action: 'ok' }), true);
});

test("a split's divider dragged, or the sidebar's edge: the app told it began, each frame's layout posted, then that it's over", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', layoutText: true, pageHosted: true }), post: b.post });
  const at = (w: number) => ({
    insets: { left: 260, top: 8, right: 8, bottom: 8 }, radius: 6, radii: [6, 6, 6, 6],
    outer: { left: 260, top: 8, right: 8, bottom: 8, radius: 6 }, container: { width: 1280, height: 800 },
    split: 's', panes: [{ id: 'a', rect: [260, 8, w, 784] }, { id: 'b', rect: [268 + w, 8, 1004 - w, 784] }],
  });
  for (const name of ['split.resizing', 'sidebar.resizing']) {
    host.reportLayout(at(500));
    b.posts.length = 0;
    host.perform(name, { on: true });
    for (let i = 1; i <= 20; i++) host.reportLayout(at(500 - i));
    host.reportLayout(at(480));
    host.perform(name, { on: false });
    assert.deepEqual(b.posts.map((p) => p.op), ['perform', ...Array(20).fill('layout'), 'perform'], name);
    assert.deepEqual([b.posts[0], b.posts.at(-1)], [{ op: 'perform', name, arg: { on: true } }, { op: 'perform', name, arg: { on: false } }]);
    assert.deepEqual(JSON.parse(b.posts[20].json).panes, at(480).panes);
  }
});

test("the app host: the page's own layout reports held while a theme switch moves its card, the motion's said, then as before", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  const g = { insets: { left: 260, top: 8, right: 8, bottom: 8 }, radius: 6, radii: [6, 6, 6, 6], outer: { left: 260, top: 8, right: 8, bottom: 8, radius: 6 }, container: { width: 1512, height: 982 }, mode: 'fullscreen' };
  const at = (left: number) => ({ ...g, insets: { ...g.insets, left } });
  host.reportLayout(at(260));
  host.holdLayout(true);
  assert.equal(host.layoutHeld, true);
  host.reportLayout(at(300)); // (the new theme's measure as it's drawn: held)
  host.reportLayout(at(270), { motion: true });
  host.reportLayout(at(285), { motion: true });
  host.reportLayout(at(300), { motion: true });
  host.reportLayout(at(300)); // (the same: once)
  host.holdLayout(false);
  host.reportLayout(at(300));
  host.reportLayout(at(310));
  assert.deepEqual(b.posts.filter((p) => p.op === 'layout').map((p) => p.geometry.insets.left), [260, 270, 285, 300, 310]);
  assert.equal(host.layout!.insets.left, 310);
});

test("the app host in Margin.app's window: a layout report sent as its JSON text when the app asks for that (`layoutText`), the same report", () => {
  const g = { insets: { left: 260, top: 8, right: 8, bottom: 8 }, radius: 6, radii: [6, 6, 6, 6], outer: { left: 260, top: 8, right: 8, bottom: 8, radius: 6 }, container: { width: 1512, height: 982 }, mode: 'fullscreen', fills: Array(4).fill('rgb(17, 17, 17)') };
  const asObject = bridge(), asText = bridge(), overBrowser = bridge();
  createAppHost({ hello: hello({ host: 'app-window' }), post: asObject.post }).reportLayout(g);
  createAppHost({ hello: hello({ host: 'app-window', layoutText: true }), post: asText.post }).reportLayout(g);
  createAppHost({ hello: hello({ layoutText: true }), post: overBrowser.post }).reportLayout(g);
  const sent = (b: ReturnType<typeof bridge>) => b.posts.filter((p) => p.op === 'layout');
  assert.equal(sent(asText).length, 1);
  assert.equal(sent(asText)[0].geometry, undefined);
  assert.deepEqual(JSON.parse(sent(asText)[0].json), sent(asObject)[0].geometry, 'the same report, as its JSON');
  assert.ok(sent(overBrowser)[0].geometry && sent(overBrowser)[0].json === undefined, 'over a browser: as it was');
});

test("the app host: a layout of another mode, or measured with the sidebar alone, reaches the app even at the same insets", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'windowed' }), post: b.post });
  const g = { insets: { left: 260, top: 8, right: 8, bottom: 8 }, radius: 6, radii: [6, 6, 6, 6], outer: { left: 260, top: 8, right: 8, bottom: 8, radius: 6 }, container: { width: 1512, height: 982 } };
  host.reportLayout({ ...g, mode: 'windowed' });
  // (Seen 2026-11-15: resized to the display before its mode was heard, the full-screen layout was dropped as the same.)
  host.reportLayout({ ...g, mode: 'fullscreen' });
  host.reportLayout({ ...g, mode: 'fullscreen' });
  host.receive({ type: 'pageOutside', on: true });
  host.reportLayout({ ...g, mode: 'fullscreen' });
  const sent = b.posts.filter((p) => p.op === 'layout').map((p) => [p.geometry.mode, p.geometry.pageOutside]);
  assert.deepEqual(sent, [['windowed', false], ['fullscreen', false], ['fullscreen', true]]);
});

test('a Library translation must preserve all pane identities, gaps and sizes', () => {
  const at = (x: number) => ({
    insets: { left: 260 + x, top: 48, right: 8 - x, bottom: 8 },
    outer: { left: 260 + x, top: 8, right: 8 - x, bottom: 8, radius: 6 },
    radius: 0, radii: [0, 0, 6, 6], container: { width: 1280, height: 800 }, split: 'pair',
    panes: [{ id: 'one', rect: [260 + x, 48, 500, 744] }, { id: 'two', rect: [772 + x, 48, 500, 744] }],
  });
  assert.equal(pageTranslation(at(100), at(30)), -70);
  const under = at(30);
  under.insets.top += 40;
  under.insets.bottom -= 40;
  assert.equal(pageTranslation(at(100), under), null, 'its panes stayed');
  for (const p of under.panes) p.rect[1] += 40;
  assert.equal(pageTranslation(at(100), under), -70, 'down under a look\u2019s bars on the way');
  const moved = at(30);
  moved.panes[1].rect[0]++;
  assert.equal(pageTranslation(at(0), moved), null);
  moved.panes[1].rect = at(30).panes[1].rect;
  moved.panes[1].id = 'three';
  assert.equal(pageTranslation(at(0), moved), null);
  moved.panes.pop();
  assert.equal(pageTranslation(at(0), moved), null);
});

test('Only a covering sidebar edge waits for paint during a hosted resize', () => {
  for (const right of [false, true]) {
    const b = bridge();
    const host = createAppHost({ hello: hello({ host: 'app-window', pageHosted: true, pageState: 'shown' }), post: b.post });
    const move = (x: number) => {
      const insets = { left: right ? 8 : x, top: 48, right: right ? x : 8, bottom: 8 };
      host.reportLayout({ insets, radius: 0, radii: [0, 0, 6, 6], outer: { ...insets, top: 8, radius: 6 }, container: { width: 1512, height: 982 } });
    };
    move(260);
    host.perform('sidebar.resizing', { on: true });
    move(280);
    move(310);
    move(306);
    move(270);
    host.perform('sidebar.resizing', { on: false });
    move(300);
    host.perform('sidebar.resizing', { on: true, keep: { width: 1100, height: 900 } });
    move(320);
    assert.deepEqual(b.posts.filter(p => p.op === 'layout').map(p => !!p.afterPaint), [false, true, true, false, false, false, false]);
    host.destroy();
  }
});

test('Library covers before moving a tile away and uncovers after requesting its return, on either side', () => {
  for (const right of [false, true]) {
    const b = bridge();
    const host = createAppHost({ hello: hello({ host: 'app-window', pageHosted: true, pageState: 'shown' }), post: b.post });
    const move = (x: number, shrink = 0) => {
      const insets = { left: right ? 8 - x : 260 + x, top: 48, right: right ? 260 + x : 8 - x, bottom: 8 + shrink };
      host.reportLayout({ insets, radius: 0, radii: [0, 0, 6, 6], outer: { ...insets, top: 8, radius: 6 }, container: { width: 1512, height: 982 } });
    };
    move(0);
    host.perform('sidebar.resizing', { on: true, slide: true });
    move(12);
    move(25);
    move(5);
    move(80);
    host.perform('sidebar.resizing', { on: false, slide: true });
    host.perform('sidebar.resizing', { on: true });
    move(90);
    host.perform('sidebar.resizing', { on: false });
    host.perform('sidebar.resizing', { on: true, slide: true });
    move(95, 2);
    assert.deepEqual(b.posts.filter(p => p.op === 'layout').map(p => [p.geometry.insets[right ? 'right' : 'left'], !!p.afterPaint]),
      [[260, false], [272, true], [285, true], [265, false], [340, true], [350, false], [355, false]],
      'only covering translations wait for WebKit, including the final step');
    host.destroy();
  }
});

test("the app host: Margin's own window's layout carries the colour around the page's corners, and a new colour or radii reach the app", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  const g = { insets: { left: 260, top: 8, right: 8, bottom: 8 }, radius: 6, radii: [6, 6, 6, 6], outer: { left: 260, top: 8, right: 8, bottom: 8, radius: 6 }, container: { width: 1512, height: 982 }, mode: 'fullscreen' };
  const grey = Array(4).fill('rgb(156, 157, 161)'), ink = Array(4).fill('rgb(17, 17, 17)');
  host.reportLayout({ ...g, fills: grey });
  host.reportLayout({ ...g, fills: [...grey] });
  host.reportLayout({ ...g, fills: ink }); // (another theme, its page area where it was)
  host.reportLayout({ ...g, radii: [15, 15, 15, 15], fills: ink });
  // (A report from the runtime's own frame, the box only: the colours as last said.)
  host.reportLayout({ ...g, radii: [15, 15, 15, 15], insets: { ...g.insets, left: 300 } });
  assert.deepEqual(b.posts.filter((p) => p.op === 'layout').map((p) => [p.geometry.fills[0], p.geometry.radii[0], p.geometry.insets.left, 'edge' in p.geometry]),
    [['rgb(156, 157, 161)', 6, 260, false], ['rgb(17, 17, 17)', 6, 260, false], ['rgb(17, 17, 17)', 15, 260, false], ['rgb(17, 17, 17)', 15, 300, false]]);
});

test("the app host: Margin's own window's layout carries its loader's colour (`under`), kept when a report leaves it out, a new one reaching the app", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  const g = { insets: { left: 260, top: 8, right: 8, bottom: 8 }, radius: 6, radii: [6, 6, 6, 6], outer: { left: 260, top: 8, right: 8, bottom: 8, radius: 6 }, container: { width: 1512, height: 982 }, mode: 'fullscreen', fills: Array(4).fill('rgb(17, 17, 17)') };
  host.reportLayout({ ...g, under: 'rgb(250, 246, 238)' });
  host.reportLayout({ ...g, under: 'rgb(250, 246, 238)' }); // (the same: once)
  // (A report from the runtime's own frame, the box only: the colour as last said.)
  host.reportLayout({ insets: { ...g.insets, left: 300 }, radius: 6, radii: g.radii, outer: g.outer, container: g.container, mode: 'fullscreen' });
  host.reportLayout({ ...g, insets: { ...g.insets, left: 300 }, under: 'rgb(255, 255, 255)' }); // (another theme's loader)
  host.reportLayout({ ...g, insets: { ...g.insets, left: 300 }, under: null }); // (none opaque: none)
  assert.deepEqual(b.posts.filter((p) => p.op === 'layout').map((p) => [p.geometry.under ?? null, p.geometry.insets.left]),
    [['rgb(250, 246, 238)', 260], ['rgb(250, 246, 238)', 300], ['rgb(255, 255, 255)', 300], [null, 300]]);
});

test("the app host in Margin's own window: the page card's state from the app (hello and `pageState`), the name of what's opening only while loading; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.deepEqual([host.pageState, host.pageOpening, host.launcher], ['empty', null, true], 'nothing hosted: empty, the launcher');
  host.receive({ type: 'pageHosted', on: true });
  host.receive({ type: 'pageState', state: 'loading', label: 'Safari' });
  assert.deepEqual([host.pageState, host.pageOpening, host.launcher], ['loading', 'Safari', false]);
  const vm = buildViewModel({ state: host.getState() as any, ui: { windowId: W, mode: host.mode, pageOpening: { name: host.pageOpening ?? '' } }, platform: host.platform });
  assert.deepEqual(vm.pageLoader, { name: 'Safari', label: 'Opening Safari…', icon: null }, "Margin's own words around the name (no apps listed: no icon)");
  assert.equal(buildViewModel({ state: host.getState() as any, ui: { windowId: W, mode: host.mode, pageOpening: { name: '' } }, platform: host.platform }).pageLoader?.label, 'Opening…');
  assert.equal(buildViewModel({ state: host.getState() as any, ui: { windowId: W, mode: host.mode }, platform: host.platform }).pageLoader, null);
  const before = emits;
  host.receive({ type: 'pageState', state: 'loading', label: 'Safari' });
  assert.equal(emits, before, 'said again as it is: nothing drawn again');
  host.receive({ type: 'pageState', state: 'shown', label: 'Safari' });
  assert.deepEqual([host.pageState, host.pageOpening], ['shown', null], 'shown: no name kept');
  host.receive({ type: 'pageState', state: 'nonsense' });
  assert.equal(host.pageState, 'empty', 'anything else: empty');
  assert.equal(emits, before + 2);
  const started = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageHosted: true, pageState: 'loading', pageOpening: 'Notes' }), post: b.post });
  assert.deepEqual([started.pageState, started.pageOpening], ['loading', 'Notes'], 'a page loaded again mid-open: its hello has it');
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'pageState', state: 'shown' });
  over.receive({ type: 'pageState', state: 'loading', label: 'Notes', bundleId: 'com.apple.Notes' });
  assert.equal(over.pageOpeningBundleId, null, '… nor an app to show the icon of');
  assert.equal(over.pageState, undefined, 'over a browser (the Windows shell): no page state');
});

test('Settings takes the page on the hosting change, with no extra render for a hidden page', () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', pageHosted: true, pageState: 'shown' }), post: bridge().post });
  const drawn: string[] = [];
  host.onState(() => drawn.push(host.launcher ? host.settingsAsked ? 'settings' : 'launcher' : 'hosted'));
  host.receive({ type: 'marginPage', page: 'settings' });
  assert.equal(host.settingsAsked, false);
  assert.deepEqual(drawn, []);
  host.receive({ type: 'pageHosted', on: false });
  assert.deepEqual(drawn, ['settings']);
  host.receive({ type: 'pageHosted', on: true });
  host.receive({ type: 'marginPage', page: null });
  assert.deepEqual(drawn, ['settings', 'hosted']);
  host.receive({ type: 'pageHosted', on: false });
  host.receive({ type: 'marginPage', page: 'settings' });
  assert.deepEqual(drawn, ['settings', 'hosted', 'launcher', 'settings'], 'already local draws immediately');
});

test("the app host in Margin's own window: a card's state (minimized, elsewhere) is its card, never the launcher, though nothing's hosted (found on the PC, 2026-12-03: the launcher drew over every theme's card)", () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: bridge().post });
  assert.equal(host.launcher, true, 'nothing hosted, nothing named: the launcher');
  host.receive({ type: 'pageState', state: 'minimized', label: 'Notes', restorable: true });
  assert.deepEqual([host.pageHosted, host.pageState, host.launcher], [false, 'minimized', false], 'minimized: its card, no launcher over it');
  host.receive({ type: 'pageState', state: 'elsewhere', label: 'Notes' });
  assert.deepEqual([host.pageState, host.launcher], ['elsewhere', false], 'elsewhere: its card too');
  host.receive({ type: 'pageState', state: 'outside', label: 'Notes', bundleId: 'com.apple.Notes' });
  assert.deepEqual([host.pageState, host.launcher], ['outside', false], 'outside: its card too');
  host.receive({ type: 'pageState', state: 'empty' });
  assert.equal(host.launcher, true, 'its card gone: the launcher again');
  const started = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageState: 'minimized', pageOpening: 'Notes', pageRestorable: true }), post: bridge().post });
  assert.equal(started.launcher, false, 'from the hello');
});

test("the app host in Margin's own window: the keys an app reads as it starts still held (`keysHeld`): checked, the four keys only, in their order; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.equal(host.keysHeld, null);
  host.receive({ type: 'keysHeld', held: { keys: ['⌘', '⌥'], app: 'Music' } });
  assert.deepEqual(host.keysHeld, { keys: ['⌥', '⌘'], app: 'Music' }, "in macOS's order");
  const before = emits;
  host.receive({ type: 'keysHeld', held: { keys: ['⌥', '⌘'], app: 'Music' } });
  assert.equal(emits, before, 'said again as it is: nothing drawn again');
  host.receive({ type: 'keysHeld', held: { keys: ['<b>', 'fn', 7], app: 'Music' } });
  assert.equal(host.keysHeld, null, 'only the four keys: nothing else held');
  host.receive({ type: 'keysHeld', held: { keys: ['⇧'], app: 'x'.repeat(500) } });
  assert.equal((host.keysHeld as { app: string | null } | null)?.app?.length, 120, 'its name bounded');
  host.receive({ type: 'keysHeld', held: { keys: ['⇧'], app: 3 } });
  assert.deepEqual(host.keysHeld, { keys: ['⇧'], app: null });
  host.receive({ type: 'keysHeld', held: null });
  assert.equal(host.keysHeld, null, 'let go');
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'keysHeld', held: { keys: ['⌘'], app: 'Music' } });
  assert.equal(over.keysHeld, null, 'over a browser: never');
});

test("the app host in Margin's own window: a split pane's loader (`paneLoading`): its item and name, checked; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.equal(host.paneLoading, null);
  host.receive({ type: 'paneLoading', pane: { item: 't-notes1', label: 'Notes', bundleId: 'com.apple.Notes' } });
  assert.deepEqual(host.paneLoading, { item: 't-notes1', name: 'Notes', bundleId: 'com.apple.Notes' });
  assert.equal(emits, 1);
  host.receive({ type: 'paneLoading', pane: { item: 't-notes1', label: 'Notes', bundleId: 'com.apple.Notes' } });
  assert.equal(emits, 1, 'said again as it is: nothing drawn again');
  host.receive({ type: 'paneLoading', pane: { item: '<b>', label: 'x', bundleId: 'com.apple.Notes' } });
  assert.equal(host.paneLoading, null, 'an item id that isn\'t one: none');
  host.receive({ type: 'paneLoading', pane: { item: 't-a', label: 'x'.repeat(500), bundleId: '../evil' } });
  const cut = host.paneLoading as { name: string, bundleId: string | null } | null;
  assert.deepEqual([cut?.name.length, cut?.bundleId], [120, null], 'its name cut, a bundle id checked');
  host.receive({ type: 'paneLoading', pane: null });
  assert.equal(host.paneLoading, null);
  const again = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', paneLoading: { item: 't-b', label: 'Safari', bundleId: 'com.apple.Safari' } }), post: b.post });
  assert.deepEqual(again.paneLoading, { item: 't-b', name: 'Safari', bundleId: 'com.apple.Safari' }, 'a page loaded again mid-open: its hello has it');
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'paneLoading', pane: { item: 't-a', label: 'Notes' } });
  assert.equal(over.paneLoading, null, 'over a browser: none');
});
test("the app host in Margin's own window: a split's panes covered by their own loaders (`panesCover`): each pane still loading, checked, at once and pane by pane; none over a browser", () => {
  // (Tirth, 2026-12-01: "When it first loads, it shows one loader with no split view and then loads the split view."
  // A split picked whose windows aren't open: the page card stays `shown` (its split drawn), each pane its loader.)
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageState: 'shown' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  const covered = () => host.panesCover; // (read anew: an assertion narrows a property read)
  assert.deepEqual(covered(), []);
  const both = [{ item: 't-te', label: 'TextEdit', bundleId: 'com.apple.TextEdit' }, { item: 't-notes', label: 'Notes', bundleId: 'com.apple.Notes' }];
  host.receive({ seq: 3, type: 'panesCover', panes: both });
  assert.deepEqual(covered(), [{ item: 't-te', name: 'TextEdit', bundleId: 'com.apple.TextEdit' }, { item: 't-notes', name: 'Notes', bundleId: 'com.apple.Notes' }], 'every pane at once');
  assert.equal(host.pageState, 'shown', 'never the page card\'s loader');
  assert.equal(emits, 1);
  host.receive({ seq: 4, type: 'panesCover', panes: both });
  assert.equal(emits, 1, 'said again as it is: nothing drawn again');
  host.receive({ seq: 5, type: 'panesCover', panes: [both[1]] });
  assert.deepEqual(covered().map((p) => p.item), ['t-notes'], 'TextEdit\'s window let through: its loader gone, Notes\' kept');
  host.receive({ type: 'panesCover', panes: [{ item: '<b>', label: 'x' }, { item: 't-a', label: 'x'.repeat(500), bundleId: '../evil' }, 7, null, ...Array.from({ length: 30 }, (_, i) => ({ item: `t-${i}`, label: 'n' }))] });
  assert.equal(covered().length, 16, 'at most 16 looked at, the bad ones dropped');
  assert.deepEqual([covered()[0].item, covered()[0].name.length, covered()[0].bundleId], ['t-a', 120, null], 'its name cut, a bundle id checked');
  host.receive({ type: 'panesCover', panes: [] });
  assert.deepEqual(covered(), [], 'over');
  host.receive({ type: 'panesCover', panes: 'nope' });
  assert.deepEqual(covered(), []);
  const again = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', panesCover: [both[1]] }), post: b.post });
  assert.deepEqual(again.panesCover, [{ item: 't-notes', name: 'Notes', bundleId: 'com.apple.Notes' }], 'a page loaded again mid-open: its hello has them');
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'panesCover', panes: both });
  assert.deepEqual(over.panesCover, [], 'over a browser: none');
});
test("the app host in Margin's own window: a split's panes kept whose window didn't open (`paneUnopened`): their items, checked; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.deepEqual(host.panesUnopened, []);
  host.receive({ type: 'paneUnopened', items: ['t-notes1'] });
  assert.deepEqual(host.panesUnopened, ['t-notes1']);
  assert.equal(emits, 1);
  host.receive({ type: 'paneUnopened', items: ['t-notes1'] });
  assert.equal(emits, 1, 'said again as it is: nothing drawn again');
  host.receive({ type: 'paneUnopened', items: ['<b>', 't-a', 't-a', 7, ...Array.from({ length: 20 }, (_, i) => `t-${i}`)] });
  assert.deepEqual(host.panesUnopened, ['t-a', 't-0', 't-1', 't-2', 't-3', 't-4', 't-5', 't-6'], 'ids checked, once each, a split\'s at most');
  host.receive({ type: 'paneUnopened', items: [['t-a', 'outside'], 't-b', ['t-c', '<b>'], ['t-a', 'quit']] });
  assert.deepEqual([host.panesUnopened, host.paneWhys], [['t-a', 't-b', 't-c'], { 't-a': 'outside' }], 'each with why, a code only');
  host.receive({ type: 'paneUnopened', items: [] });
  assert.deepEqual([host.panesUnopened, host.paneWhys], [[], {}]);
  host.receive({ type: 'paneUnopened', items: 'nope' });
  assert.deepEqual(host.panesUnopened, [], 'not a list: none');
  const again = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', paneUnopened: ['t-b'] }), post: b.post });
  assert.deepEqual(again.panesUnopened, ['t-b'], 'a page loaded again: its hello has them');
  const over = createAppHost({ hello: hello({ paneUnopened: ['t-b'] }), post: b.post });
  over.receive({ type: 'paneUnopened', items: ['t-a'] });
  assert.deepEqual(over.panesUnopened, [], 'over a browser: none');
});
test("the app host in Margin's own window: no word of cut panes or the pointer over one (the arrow opens a pane: docs/FLEX-SPLIT.md step 1); no slide", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post }) as any;
  host.receive({ type: 'paneCut', panes: { 't-notes1': { window: 20 } } });
  host.receive({ type: 'paneHover', window: 20 });
  assert.equal(host.paneCuts, undefined);
  assert.equal(host.paneHover, undefined);
  assert.equal(host.perform('split.slide', { item: 't-notes1', side: 'right' }), false);
});

test("the app host in Margin's own window: every app's known minimum (`appMin`, `web` for Safari's pages), checked; in its hello; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.deepEqual(host.appMinimums, {});
  host.receive({ type: 'appMin', apps: { web: [574, 220], 'com.apple.Notes': [700.2, 400] } });
  assert.deepEqual(host.appMinimums, { web: [574, 220], 'com.apple.Notes': [701, 400] });
  assert.equal(emits, 1);
  host.receive({ type: 'appMin', apps: { web: [574, 220], 'com.apple.Notes': [701, 400] } });
  assert.equal(emits, 1, 'said again as it is: nothing drawn again');
  host.receive({ type: 'appMin', apps: { '<b>': [1, 1], web: [-5, 1e9], x: 'no' } });
  assert.deepEqual(host.appMinimums, { web: [0, 0] }, 'a key that isn\'t one, a size that isn\'t sane: dropped or nothing');
  const again = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', appMin: { web: [574, 220] } }), post: b.post });
  assert.deepEqual(again.appMinimums, { web: [574, 220] }, 'a page loaded again: its hello has them');
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'appMin', apps: { web: [574, 220] } });
  assert.deepEqual(over.appMinimums, {}, 'over a browser: none');
});

test("the app host in Margin's own window: the pane whose window has its browser's toolbar in it (`paneOpens`), and none again; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.equal(host.paneOpens, null);
  host.receive({ type: 'paneOpens', items: { 't-1': [499.4, 0] } });
  assert.deepEqual(host.paneOpens, { item: 't-1', need: [500, 0] });
  host.receive({ type: 'paneOpens', items: { 't-1': [500, 0] } });
  assert.equal(emits, 1, 'said again as it is: nothing drawn again');
  for (const items of [{}, { 't-1': 'nope' }, null, { 't-1': [1] }]) {
    host.receive({ type: 'paneOpens', items: { 't-1': [762, 533] } });
    assert.deepEqual(host.paneOpens, { item: 't-1', need: [762, 533] });
    host.receive({ type: 'paneOpens', items });
    assert.equal(host.paneOpens, null, `${JSON.stringify(items)}: none`);
  }
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'paneOpens', items: { 't-1': [500, 0] } });
  assert.equal(over.paneOpens, null, 'over a browser: none');
});

test("the app host in Margin's own window: a split's panes' minimums and floors (`paneMin`, a floor `[w,h,1]`), each apart; in its hello; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.deepEqual([host.paneMinimums, host.paneFloors], [{}, {}]);
  host.receive({ type: 'paneMin', items: { 't-1': [574, 220], 'app-2': [856.4, 553, 1] } });
  assert.deepEqual(host.paneMinimums, { 't-1': [574, 220] }, 'a tile\'s minimum: the arrow that opens its pane');
  assert.deepEqual(host.paneFloors, { 'app-2': [857, 553] }, 'a window-mode window\'s floor (docs/PEEK-SPLIT.md §4c)');
  assert.equal(emits, 1);
  host.receive({ type: 'paneMin', items: { 't-1': [574, 220], 'app-2': [857, 553, 1] } });
  assert.equal(emits, 1, 'said again as it is: nothing drawn again');
  host.receive({ type: 'paneMin', items: { 't-1': [574, 220] } });
  assert.deepEqual(host.paneFloors, {}, 'its floor gone');
  assert.equal(emits, 2);
  host.receive({ type: 'paneMin', items: { a: [1, 2, 3], b: [7, 8, 3, 4], c: [5, 6, 1], d: [1, 2, 3, 4, 5] } });
  assert.deepEqual([host.paneMinimums, host.paneFloors], [{ b: [7, 8] }, { b: [3, 4], c: [5, 6] }], 'four: both; a third number but 1, or a fifth: dropped');
  const again = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', paneMin: { 'app-2': [857, 553, 1] } }), post: b.post });
  assert.deepEqual([again.paneMinimums, again.paneFloors], [{}, { 'app-2': [857, 553] }], 'a page loaded again: its hello has them');
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'paneMin', items: { 'app-2': [857, 553, 1] } });
  assert.deepEqual(over.paneFloors, {}, 'over a browser: none');
});

test("the app host in Margin's own window: a web item's picture for its card (`pagePicture`), only a picture's data URL, only while `elsewhere`; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  const shot = 'data:image/jpeg;base64,QUJD';
  host.receive({ type: 'pagePicture', data: shot });
  assert.equal(host.pagePicture, null, 'not elsewhere yet: none drawn');
  assert.equal(emits, 0, '… and nothing drawn again for it');
  host.receive({ type: 'pageState', state: 'elsewhere', label: 'Example' });
  assert.equal(host.pagePicture, shot, 'elsewhere: the picture the app sent');
  host.receive({ type: 'pagePicture', data: shot });
  const before = emits;
  for (const odd of ['javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', 'data:image/jpeg;base64,QU"onload=x', 42]) {
    host.receive({ type: 'pagePicture', data: odd });
    assert.equal(host.pagePicture, null, `not a JPEG or PNG data URL: none (${String(odd).slice(0, 30)})`);
  }
  host.receive({ type: 'pagePicture', data: 'data:image/png;base64,' + 'A'.repeat(9 * 1024 * 1024) });
  assert.equal(host.pagePicture, null, 'too large: none');
  host.receive({ type: 'pagePicture', data: shot });
  assert.equal(host.pagePicture, shot);
  assert.ok(emits > before);
  host.receive({ type: 'pageState', state: 'shown' });
  assert.equal(host.pagePicture, null, 'shown: none');
  const again = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageHosted: false, pageState: 'elsewhere', pageOpening: 'Example', pagePicture: shot }), post: b.post });
  assert.equal(again.pagePicture, shot, 'a page loaded again while elsewhere: its hello has it');
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'pageState', state: 'elsewhere', label: 'Example' });
  over.receive({ type: 'pagePicture', data: shot });
  assert.equal(over.pagePicture ?? null, null, 'over a browser: none');
});

test("the app host in Margin's own window: an app picked in another Margin window: this one keeps its own row in front, till that row is closed or its launcher is up", () => {
  const host = createAppHost({ hello: hello({ host: 'app-window' }), post: bridge().post });
  const front = () => buildViewModel({ state: host.getState() as any, ui: { windowId: W, mode: host.mode }, platform: host.platform }).tab?.title ?? null;
  const told = (open: any) => { host.receive({ type: 'changes', changes: { openTabs: { newValue: open } } }); return front(); };
  assert.equal(front(), 'Docs');
  // (The open rows are told as that window's then, every one, the one it picked in front.)
  const open: any = structuredClone(stored().openTabs), theirs = structuredClone(open);
  for (const t of Object.values(theirs.tabs) as any[]) Object.assign(t, { windowId: 99, active: t.id === 12 });
  host.receive({ type: 'pageState', state: 'elsewhere', label: 'Docs' });
  assert.equal(told(theirs), 'Docs', 'the other window has Mail in front, this one Docs as before');
  // (The Archive here, nothing shown in any window: the rows are told as the first window's.)
  host.receive({ type: 'pageState', state: 'empty' });
  const none = structuredClone(theirs);
  for (const t of Object.values(none.tabs) as any[]) t.active = false;
  assert.equal(told(none), null, 'its launcher or the Archive: no row in front');
  // (Settings is Margin's own page: nothing hosted either, but its row is this window's. Only that one: not the page's that
  // was in front before the Archive.)
  host.receive({ type: 'marginPage', page: 'settings' });
  assert.equal(told(structuredClone(theirs)), null, 'Settings shown here: not the row before the Archive');
  const settings = structuredClone(theirs);
  settings.tabs[13].url = 'margin://settings';
  assert.equal(told(settings), 'Docs', 'Settings shown here: its row stays in front');
  // (The theme store the same: a page of Margin's own.)
  settings.tabs[13].url = 'margin://themes';
  host.receive({ type: 'marginPage', page: 'themes' });
  assert.deepEqual([told(structuredClone(settings)), host.themesAsked, host.settingsAsked], ['Docs', true, false]);
  host.receive({ type: 'marginPage', page: 'nothing' });
  assert.deepEqual([host.marginPage, host.themesAsked], [null, false], 'a page this window doesn\'t have: none');
  host.receive({ type: 'marginPage', page: null });
  host.receive({ type: 'pageState', state: 'elsewhere', label: 'Docs' });
  assert.equal(told(structuredClone(theirs)), 'Docs', '... as before after it');
  delete theirs.tabs[13];
  assert.equal(told(structuredClone(theirs)), null, 'Docs closed: nothing in front here, never the other window\'s');
  for (const t of Object.values(open.tabs) as any[]) t.active = t.id === 11;
  assert.equal(told(open), 'News A', 'this window picked again: as it\'s told');
});

test("the app host in Margin's own window: the app's `loading` for its items draws each one's row and the bar of the one in front", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  const front = Object.values((host.getState() as any).tabs as Record<string, any>).find((t) => t.active)!;
  host.receive({ type: 'push', msg: { type: 'loading', tabIds: [front.id] } });
  assert.equal((host.getState() as any).tabs[front.id].loading, true);
  const vm = buildViewModel({ state: host.getState() as any, ui: { windowId: W, mode: host.mode }, platform: host.platform });
  assert.equal(vm.tab?.loading, true, 'the tab in front: the theme\'s bar');
  host.receive({ type: 'push', msg: { type: 'loading', tabIds: [] } });
  assert.notEqual((host.getState() as any).tabs[front.id].loading, true);
});

test('cornerFill: what the theme draws around the page\'s rounded corners, from computed styles: each corner\'s colour (its sharp shadows as painted, else a background) and the border', () => {
  const el = (style: Record<string, string>, parent: any = null) => ({ style, parentElement: parent });
  const base = { borderTopWidth: '0px', borderLeftWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderTopStyle: 'none', borderTopColor: 'rgb(0, 0, 0)', paddingTop: '0px', paddingLeft: '0px', paddingRight: '0px', paddingBottom: '0px', boxShadow: 'none', backgroundColor: 'rgba(0, 0, 0, 0)', borderTopLeftRadius: '0px', borderTopRightRadius: '0px', borderBottomRightRadius: '0px', borderBottomLeftRadius: '0px' };
  const getStyle = (e: any) => ({ ...base, ...e.style });
  const getBox = () => ({ width: 1000, height: 800 });
  const radius = (r: string) => ({ borderTopLeftRadius: r, borderTopRightRadius: r, borderBottomRightRadius: r, borderBottomLeftRadius: r });
  // A hard-edged card: a 3 px ink border (its inner edge is the rounded page area), an ink shadow 6 px down and right over
  // the space's colour as a spread: ink at the bottom right only.
  const nb = { borderTopWidth: '3px', borderLeftWidth: '3px', borderRightWidth: '3px', borderBottomWidth: '3px', borderTopStyle: 'solid', borderTopColor: 'rgb(17, 17, 17)', ...radius('18px'), boxShadow: 'rgb(17, 17, 17) 6px 6px 0px 0px, rgb(255, 222, 0) 0px 0px 0px 1512px' };
  assert.deepEqual(cornerFill(el(nb) as any, { getStyle, getBox }), { fills: ['rgb(255, 222, 0)', 'rgb(255, 222, 0)', 'rgb(17, 17, 17)', 'rgb(255, 222, 0)'], edge: { width: 3, color: 'rgb(17, 17, 17)' } });
  // Arcadia: its frame, a spread shadow in the space's tint (a mixed colour, as computed); its soft card shadow (blurred) left out; no border.
  assert.deepEqual(cornerFill(el({ ...radius('10px'), boxShadow: 'color(srgb 0.801961 0.768627 0.939216) 0px 0px 0px 1512px' }) as any, { getStyle, getBox }), { fills: Array(4).fill('color(srgb 0.801961 0.768627 0.939216)'), edge: null });
  assert.deepEqual(cornerFill(el({ ...radius('6.25px'), boxShadow: 'rgb(156, 157, 161) 0px 0px 0px 1512px' }) as any, { getStyle, getBox }), { fills: Array(4).fill('rgb(156, 157, 161)'), edge: null });
  // Offset ink edges cover a rounded corner's point where they're painted (up: the top ones; right: the right ones), a
  // blurred and an inset one never, the ground as a spread elsewhere.
  assert.deepEqual(cornerFill(el({ ...radius('12px'), boxShadow: 'rgb(0, 0, 0) 0px -12px 0px 0px, rgb(0, 0, 0) 12px 0px 0px 0px, rgba(0, 0, 0, 0.2) 0px 0px 4px 2px, rgb(1, 2, 3) 0px 0px 0px 20px inset, rgb(40, 50, 60) 0px 0px 0px 1512px' }) as any, { getStyle, getBox })?.fills,
    ['rgb(0, 0, 0)', 'rgb(0, 0, 0)', 'rgb(0, 0, 0)', 'rgb(40, 50, 60)']);
  // Pixel: a square card: its corner points are inside it (no shadow painted there): what's behind it.
  assert.deepEqual(cornerFill(el({ boxShadow: 'rgb(0, 0, 0) 0px -3px 0px 0px, rgb(40, 50, 60) 0px 0px 0px 1512px' }, el({ backgroundColor: 'rgb(1, 1, 1)' })) as any, { getStyle, getBox })?.fills, Array(4).fill('rgb(1, 1, 1)'));
  // None: the nearest background drawn above it; nothing at all: null.
  assert.deepEqual(cornerFill(el({}, el({ backgroundColor: 'rgba(0, 0, 0, 0)' }, el({ backgroundColor: 'rgb(9, 9, 9)' }))) as any, { getStyle, getBox })?.fills, Array(4).fill('rgb(9, 9, 9)'));
  assert.equal(cornerFill(el({ boxShadow: 'rgba(0, 0, 0, 0) 0px 0px 0px 100px' }) as any, { getStyle, getBox }), null);
  assert.equal(cornerFill(null), null);
  assert.deepEqual(splitShadows('rgb(1, 2, 3) 0px 0px 0px 4px, color(srgb 1 0 0 / 0.5) 1px 1px 0px 0px'), ['rgb(1, 2, 3) 0px 0px 0px 4px', 'color(srgb 1 0 0 / 0.5) 1px 1px 0px 0px']);
});

test('the sidebar\'s width: fixed only beside a tile; under a hosted window it\'s dragged, the host told when a change begins and ends', async () => {
  const { installResize } = await import('../app/shared/ui/behaviors/resize.ts');
  const listeners: Record<string, (e: any) => void> = {};
  const handle = { classList: { add() {}, remove() {} }, setPointerCapture() {}, releasePointerCapture() {} };
  const saved: any[] = [];
  // What happened, in order: the host's performs, each layout flushed, each save.
  const log: string[] = [];
  let pageOutside = false;
  let fixed = false; // the theme's root marked by the host (overlay.ts followOutside, host-app.ts sidebarFixed)
  let width = 260;
  const rt: any = {
    view: { behaviorAt: () => ({ el: handle }), rootElement: () => ({ classList: { add() {}, remove() {} }, hasAttribute: (n: string) => fixed && n === 'm-sidebar-fixed' }), scheduleLayout() {}, flushLayout() { log.push('layout') } },
    theme: { id: 'arcadia', manifest: { settings: { sidebarWidth: { type: 'number', default: 260, min: 160, max: 500 } }, layout: {} } },
    get vm() { return { window: { pageOutside }, settings: { sidebarWidth: width } }; },
    container: {}, warn() {}, scale: () => 1,
    listen: (_el: unknown, type: string, fn: (e: any) => void) => { listeners[type] = fn; },
    setThemeSettings: (v: any, o?: { live?: boolean }) => { saved.push(v); if (!o?.live) { width = v.sidebarWidth; log.push(`save ${v.sidebarWidth}`); } },
    host: { send: async () => undefined, perform: (name: string, arg: any) => { log.push(`${name} ${arg.on}`); return true; } },
  };
  const pageDrag: boolean[] = [];
  rt.resizePage = (on: boolean) => pageDrag.push(on);
  installResize(rt);
  const ev = (x: number) => ({ button: 0, pointerId: 1, clientX: x, target: handle, preventDefault() {}, stopPropagation() {} });
  pageOutside = true;
  listeners.pointerdown(ev(260));
  listeners.pointermove(ev(300));
  listeners.dblclick(ev(260));
  assert.deepEqual([saved, log], [[], []], 'beside a tile: no drag, no reset, nothing told');
  pageOutside = false;
  fixed = true;
  listeners.pointerdown(ev(260));
  listeners.pointermove(ev(320));
  assert.deepEqual([saved, log], [[], []], 'the root marked m-sidebar-fixed: no drag');
  fixed = false;
  // Which hosts mark it: a tile only; a hosted window above the page area doesn't.
  const tile = createAppHost({ hello: hello({ host: 'app-window', pageOutside: true }), post: bridge().post });
  const above = createAppHost({ hello: hello({ host: 'app-window', pageHosted: true }), post: bridge().post });
  assert.deepEqual([sidebarFixed(tile), sidebarFixed(above), above.sidebarDocked, sidebarFixed(null)], [true, false, false, false], 'fixed beside a tile; with a hosted window in the page area neither fixed nor kept docked');
  // A drag: told once as the width first changes, and once when it's over, after the last layout was flushed.
  listeners.pointerdown(ev(260));
  assert.deepEqual(log, [], 'a press alone: nothing told');
  listeners.pointermove(ev(260));
  assert.deepEqual(log, [], 'no change of the width yet: nothing told');
  listeners.pointermove(ev(300));
  listeners.pointermove(ev(310));
  assert.deepEqual(saved.at(-1), { sidebarWidth: 310 }, 'dragged, live');
  assert.deepEqual(log, ['sidebar.resizing true'], 'told once, at the first change');
  listeners.pointerup(ev(310));
  assert.deepEqual(log, ['sidebar.resizing true', 'save 310', 'layout', 'sidebar.resizing false'], 'let go: saved, the last layout reported, then told it\'s over');
  listeners.pointerup(ev(310));
  assert.equal(log.length, 4, 'over once');
  assert.deepEqual(pageDrag, [true, false], 'the page follows one drag, only after movement');
  // A press let go without a move: saved as before, nothing told.
  log.length = 0;
  listeners.pointerdown(ev(310));
  listeners.pointerup(ev(310));
  assert.deepEqual(log, ['save 310'], 'no change: nothing told');
  // Double-click: the default, as one change (begun and over).
  log.length = 0;
  listeners.dblclick(ev(310));
  assert.deepEqual(log, ['sidebar.resizing true', 'save 260', 'layout', 'sidebar.resizing false'], 'the reset: one change');
  log.length = 0;
  listeners.dblclick(ev(260));
  assert.deepEqual(log, ['save 260'], 'at the default already: nothing told');
});

test('the sidebar\'s edge stops where the page area would be narrower than the hosted window\'s own minimum (Split View\'s divider), slow or fast, a reset too', async () => {
  const { installResize } = await import('../app/shared/ui/behaviors/resize.ts');
  const listeners: Record<string, (e: any) => void> = {};
  const handle = { classList: { add() {}, remove() {} }, setPointerCapture() {}, releasePointerCapture() {} };
  const live: number[] = [];
  const saves: number[] = [];
  let width = 260;
  // The page area 1244 wide beside a 260 sidebar (1512 wide, the page 8 from the right): the app's own window's layout.
  const host: any = { pageMinWidth: 1100, layout: { insets: { left: 260, top: 8, right: 8, bottom: 8 }, container: { width: 1512, height: 949 } }, send: async () => undefined, perform: () => true };
  const rt: any = {
    view: { behaviorAt: () => ({ el: handle }), rootElement: () => ({ classList: { add() {}, remove() {} }, hasAttribute: () => false }), scheduleLayout() {}, flushLayout() {} },
    theme: { id: 'arcadia', manifest: { settings: { sidebarWidth: { type: 'number', default: 260, min: 160, max: 500 } }, layout: {} } },
    get vm() { return { window: { pageOutside: false }, settings: { sidebarWidth: width } }; },
    container: {}, warn() {}, scale: () => 1,
    listen: (_el: unknown, type: string, fn: (e: any) => void) => { listeners[type] = fn; },
    setThemeSettings: (v: any, o?: { live?: boolean }) => { if (o?.live) live.push(v.sidebarWidth); else { width = v.sidebarWidth; saves.push(width); } },
    host,
  };
  rt.resizePage = () => {};
  installResize(rt);
  const ev = (x: number) => ({ button: 0, pointerId: 1, clientX: x, target: handle, preventDefault() {}, stopPropagation() {} });
  // Slow: one point a move, past the floor (the page area 1100 at a 404 sidebar).
  listeners.pointerdown(ev(260));
  for (let x = 261; x <= 500; x += 1) listeners.pointermove(ev(x));
  assert.equal(Math.max(...live), 404, 'never wider than the page area\'s floor allows');
  listeners.pointerup(ev(500));
  assert.equal(saves.at(-1), 404, 'let go there');
  // Fast: one move far past it, and back.
  host.layout = { ...host.layout, insets: { ...host.layout.insets, left: 404 } };
  live.length = 0;
  listeners.pointerdown(ev(404));
  listeners.pointermove(ev(300));
  listeners.pointermove(ev(800));
  assert.deepEqual(live, [300, 404], 'a fast move past it stops at it; narrower is free');
  listeners.pointerup(ev(800));
  assert.equal(saves.at(-1), 404);
  // Under the floor already (the shown window wider than the page area): no wider at all, narrower as usual.
  host.pageMinWidth = 1200;
  live.length = 0;
  listeners.pointerdown(ev(404));
  listeners.pointermove(ev(450));
  assert.deepEqual(live, [], 'no wider when the page area is under its floor');
  listeners.pointermove(ev(350));
  assert.deepEqual(live, [350], 'narrower as usual');
  listeners.pointerup(ev(350));
  // A floor said mid-drag holds from the next move; none: no limit but the theme's.
  host.pageMinWidth = 0;
  host.layout = { ...host.layout, insets: { ...host.layout.insets, left: 350 } };
  live.length = 0;
  listeners.pointerdown(ev(350));
  listeners.pointermove(ev(420));
  host.pageMinWidth = 1100;
  listeners.pointermove(ev(480));
  assert.deepEqual(live, [420, 404], 'the floor said mid-drag: the next move stops at it (the page area 1154 at the press, 54 above it)');
  listeners.pointerup(ev(480));
  host.pageMinWidth = 0;
  listeners.pointerdown(ev(404));
  host.layout = { ...host.layout, insets: { ...host.layout.insets, left: 404 } };
  listeners.pointermove(ev(500));
  assert.equal(live.at(-1), 500, 'no floor: the theme\'s max only');
  listeners.pointerup(ev(500));
  // Arcadia's own step (10): the edge stops at the floor exactly while dragged, and lets go at the step under it, never
  // past it (the real screen, 2026-11-18 10:31: live 404, the page area 1100; let go 400, 1104).
  rt.theme.manifest.settings.sidebarWidth.step = 10;
  host.pageMinWidth = 1100;
  host.layout = { ...host.layout, insets: { ...host.layout.insets, left: 240 } };
  width = 240;
  live.length = 0;
  listeners.pointerdown(ev(240));
  for (let x = 250; x <= 500; x += 10) listeners.pointermove(ev(x));
  assert.equal(Math.max(...live), 404, 'stopped at the floor exactly');
  listeners.pointerup(ev(500));
  assert.equal(saves.at(-1), 400, 'let go at the step under the floor, not 410');
  rt.theme.manifest.settings.sidebarWidth.step = undefined;
  // The reset to the default (260) widens the page: free; a default past the floor stops at it.
  host.pageMinWidth = 1300;
  host.layout = { ...host.layout, insets: { ...host.layout.insets, left: 160 } };
  width = 160;
  listeners.dblclick(ev(160));
  assert.equal(saves.at(-1), 204, 'the reset stops where the page area is at its floor (1344 − 1300 + 160)');
});

test('the app host: the hosted window\'s own minimum width, from the hello and as it changes (its own window only)', () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', pageHosted: true, pageMinWidth: 1047.5 }), post: bridge().post });
  assert.equal(host.pageMinWidth, 1048, 'from the hello, whole points up');
  host.receive({ type: 'pageMin', width: 1100 });
  assert.equal(host.pageMinWidth, 1100);
  host.receive({ type: 'pageMin', width: null });
  assert.equal(host.pageMinWidth, 0, 'none');
  host.receive({ type: 'pageMin', width: 'wide' });
  assert.equal(host.pageMinWidth, 0, 'not a number: none');
  const over = createAppHost({ hello: hello({ pageMinWidth: 1100 }), post: bridge().post });
  over.receive({ type: 'pageMin', width: 1100 });
  assert.equal(over.pageMinWidth, 0, 'over a browser window: never');
});

test('the app host: a space swipe\'s detent tick goes to the app (its own window only)', () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window' }), post: b.post });
  assert.equal(host.perform('haptic.alignment'), true);
  assert.deepEqual(b.posts.at(-1), { op: 'perform', name: 'haptic.alignment' });
  const over = bridge();
  assert.equal(createAppHost({ hello: hello(), post: over.post }).perform('haptic.alignment'), false, 'over a browser window: not the app\'s');
  assert.deepEqual(over.posts, []);
});

test('the app host: the sidebar\'s width being dragged goes to the app (its own window only); a layout that leaves the corners out keeps them', () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', pageHosted: true }), post: b.post });
  assert.equal(host.perform('sidebar.resizing', { on: true }), true);
  assert.deepEqual(b.posts.at(-1), { op: 'perform', name: 'sidebar.resizing', arg: { on: true } });
  assert.equal(host.perform('sidebar.resizing', { on: false }), true);
  assert.deepEqual(b.posts.at(-1), { op: 'perform', name: 'sidebar.resizing', arg: { on: false } });
  assert.equal(host.perform('sidebar.resizing', {}), false, 'not a word about on or off: refused');
  const over = bridge();
  assert.equal(createAppHost({ hello: hello(), post: over.post }).perform('sidebar.resizing', { on: true }), false, 'over a browser window: not the app\'s');
  assert.deepEqual(over.posts, []);
  // The page's own measure says what the theme draws around the corners; the runtime's frame (a width being dragged)
  // measures the box only: the colours stay as last said, so the ground the app puts under the page area keeps its colour.
  const g = (left: number) => ({ insets: { left, top: 8, right: 8, bottom: 8 }, radius: 6, radii: [6, 6, 6, 6], container: { width: 1512, height: 949 }, windowId: W });
  const fills = Array(4).fill('rgb(156, 157, 161)');
  host.reportLayout({ ...g(260), fills } as any);
  host.reportLayout(g(300) as any);
  const last = () => b.posts.filter((p) => p.op === 'layout').at(-1)?.geometry;
  assert.deepEqual([last().insets.left, last().fills], [300, fills], 'dragged: the colours as last said');
  const layouts = b.posts.filter((p) => p.op === 'layout').length;
  host.reportLayout({ ...g(300), fills } as any);
  assert.equal(b.posts.filter((p) => p.op === 'layout').length, layouts, 'the page\'s measure of the same place: not posted twice');
  host.reportLayout({ ...g(300), fills: null } as any);
  assert.equal(last().fills, null, 'said as none (a theme that draws nothing there): none');
});

test('the app host: other messages are the page\'s; nothing after destroy', () => {
  const got: string[] = [];
  const host = createAppHost({ hello: hello(), post: bridge().post, onMessage: (m) => got.push(m.type) });
  host.receive({ type: 'command', name: 'palette' });
  host.receive({ type: 'pointer', x: 1, y: 2 });
  host.receive(null);
  assert.deepEqual(got, ['command', 'pointer']);
  host.destroy();
  host.receive({ type: 'command' });
  assert.deepEqual(got, ['command', 'pointer']);
});

test("the app host in Margin's own window: said by the hello's host, its mode the window's; not otherwise", () => {
  const over = createAppHost({ hello: hello(), post: bridge().post });
  assert.equal(over.appWindow, false, 'over a browser window by default');
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'windowed', windows: [{ windowId: W, id: W, state: 'normal', focused: true }] }), post: b.post });
  assert.equal(host.appWindow, true);
  assert.equal(host.mode, 'windowed');
  const drawn: (string | undefined)[] = [];
  host.onState(() => drawn.push(host.mode));
  host.receive({ type: 'windows', list: [{ windowId: W, id: W, state: 'fullscreen', focused: true }] });
  assert.deepEqual(drawn, ['fullscreen'], 'Margin\'s window into full screen: drawn so');
  assert.equal(host.launcher, true, 'nothing hosted beside it: its page area is the launcher, never a see-through hole');
  assert.equal(host.inNewTab, false, 'not a browser tab: what the launcher opens is a new item (newTab)');
  host.receive({ type: 'pageOutside', on: true });
  assert.equal(host.launcher, false, 'hosting beside it: no page area of its own, no launcher');
  host.receive({ type: 'pageOutside', on: false });
  assert.equal(host.launcher, true, 'nothing hosted again: the launcher again');
  host.receive({ type: 'pageHosted', on: true });
  assert.equal(host.pageHosted, true);
  assert.equal(host.launcher, false, 'a hosted app\'s window above the page area (window mode): no launcher (its field would take the keys)');
  // Whether the page area may pass the window's edge (margin-core's page_slides, the root's m-page-slides): Margin's
  // own page by default; the app's word after; never over a browser's page.
  assert.equal(host.pageSlides, true, 'Margin\'s own page: it may pass the window\'s edge');
  const slid: boolean[] = [];
  const off = host.onState(() => slid.push(host.pageSlides));
  host.receive({ type: 'pageSlides', on: false });
  host.receive({ type: 'pageSlides', on: false });
  host.receive({ type: 'pageSlides', on: true });
  off();
  assert.deepEqual(slid, [false, true], 'each change drawn once');
  assert.equal(over.pageSlides, false, 'over a browser\'s page: never');
  assert.equal(createAppHost({ hello: hello({ host: 'app-window', pageHosted: true, pageSlides: false }), post: bridge().post }).pageSlides, false, 'the hello\'s word');
  assert.equal(host.pageOutside, false, 'window mode: laid out with a page area of its own');
  assert.equal(host.sidebarDocked, false, 'an app\'s window in the page area: the sidebar as the person keeps it (Margin\'s window is in front of that window)');
  // The view model: Keep open off, hidden; out over the app's window from the edge (Tirth, 2026-11-20; docked whatever
  // its setting until then); Keep open on, docked.
  const state = host.getState() as PageState;
  const closed = { ...state, settings: { ...state.settings, sidebarPinnedOpen: false } };
  const kept = { ...state, settings: { ...state.settings, sidebarPinnedOpen: true } };
  for (const [s, sidebar, want] of [[closed, undefined, 'hidden'], [closed, 'peek', 'peek'], [kept, undefined, 'open']] as const) {
    const vm = buildViewModel({ state: s, ui: { windowId: W, mode: 'fullscreen', sidebarDocked: host.sidebarDocked, ...(sidebar ? { sidebar } : {}) }, platform: host.platform });
    assert.equal(vm.window.sidebar, want, `hosting, ${sidebar ?? (s === kept ? 'Keep open on' : 'Keep open off')}: ${want}`);
    assert.equal(vm.window.pageOutside, false, 'its own page area, not the sidebar alone');
  }
  host.receive({ type: 'pageHosted', on: false });
  assert.equal(host.sidebarDocked, false, 'that window gone: the sidebar follows its setting again');
  assert.equal(host.launcher, true, 'that window gone: the launcher again');
  assert.equal(createAppHost({ hello: hello({ pageHosted: true }), post: bridge().post }).pageHosted, false, 'only in Margin\'s own window');
  assert.equal(createAppHost({ hello: hello({ host: 'app-window', pageHosted: true }), post: bridge().post }).launcher, false, 'from the hello');
  assert.equal(host.perform('navigate', { url: 'https://example.com/' }), false, 'an address opens as a new tab (the runtime sends newTab)');
  assert.equal(host.perform('window.fullscreen'), true);
  assert.deepEqual(b.posts.at(-1), { op: 'perform', name: 'window.fullscreen', arg: null });
});

test("the app host: Margin's own window hosting another app's window beside it (pageOutside): the sidebar alone, always docked", () => {
  const over = createAppHost({ hello: hello({ pageOutside: true }), post: bridge().post });
  assert.equal(over.pageOutside, false, 'only in Margin\'s own window');
  const host = createAppHost({ hello: hello({ host: 'app-window', pageOutside: true }), post: bridge().post });
  assert.equal(host.pageOutside, true, 'from the hello');
  assert.equal(host.sidebarDocked, true, 'beside a tile: docked');
  const drawn: boolean[] = [];
  host.onState(() => drawn.push(host.pageOutside));
  host.receive({ type: 'pageOutside', on: false });
  host.receive({ type: 'pageOutside', on: false });
  host.receive({ type: 'pageOutside', on: true });
  assert.deepEqual(drawn, [false, true], 'drawn again each time it changes, only then');
  // The view model: the sidebar docked even with Keep open off, or put away by its key (peek, hidden).
  const state = host.getState() as PageState;
  const closed = { ...state, settings: { ...state.settings, sidebarPinnedOpen: false } };
  for (const sidebar of [undefined, 'hidden', 'peek'] as const) {
    const vm = buildViewModel({ state: closed, ui: { windowId: W, mode: 'fullscreen', pageOutside: true, ...(sidebar ? { sidebar } : {}) }, platform: host.platform });
    assert.equal(vm.window.sidebar, 'open', `${sidebar ?? 'Keep open off'}: docked`);
    assert.equal(vm.window.pageOutside, true);
  }
  const plain = buildViewModel({ state: closed, ui: { windowId: W, mode: 'fullscreen' }, platform: host.platform });
  assert.equal(plain.window.sidebar, 'hidden', 'not hosting: Keep open off hides it, as before');
  assert.equal(plain.window.pageOutside, false);
});

test('the window\'s buttons: minimize goes to the app, the window in front told from its list and drawn again as it changes', () => {
  const list = (focused?: boolean) => [{ windowId: 9, id: 9, state: 'normal', focused: false }, { windowId: W, id: W, state: 'fullscreen', ...(focused == null ? {} : { focused }) }];
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', windows: list(false) }), post: b.post });
  assert.equal(host.focused, false, 'from the hello');
  assert.equal(createAppHost({ hello: hello({ host: 'app-window', windows: list() }), post: b.post }).focused, true, 'not said: in front');
  assert.equal(createAppHost({ hello: hello({ windows: list(false) }), post: b.post }).focused, true, 'over a browser\'s page there are no buttons of ours');
  const drawn: boolean[] = [];
  host.onState(() => drawn.push(!!host.focused));
  host.receive({ type: 'windows', list: list(true) });
  host.receive({ type: 'windows', list: list(true) });
  host.receive({ type: 'windows', list: list(false) });
  assert.deepEqual(drawn, [true, false], 'drawn again each time it changes, only then');
  host.receive({ type: 'state', state: stored(), windows: list(true) });
  assert.equal(host.focused, true, 'a state\'s own list too');
  for (const name of ['window.close', 'window.minimize', 'window.fullscreen']) {
    assert.equal(host.perform(name), true);
    assert.deepEqual(b.posts.at(-1), { op: 'perform', name, arg: null });
  }
  host.destroy();
});

test('chromeRects: every drag region with a box (the window\'s buttons are the theme\'s own, pressed in the page)', () => {
  type FakeEl = { getBoundingClientRect: () => { left: number, top: number, width: number, height: number } };
  const el = (r: number[]): FakeEl => ({ getBoundingClientRect: () => ({ left: r[0], top: r[1], width: r[2], height: r[3] }) });
  const root = (controls: FakeEl[], drags: FakeEl[]) => ({ querySelectorAll: (sel: string) => (sel === 'm-window-controls' ? controls : sel === 'm-drag-region' ? drags : []) }) as unknown as Element;
  assert.deepEqual(chromeRects(root([el([6.2, 7, 60, 14])], [el([80, 0, 180.2, 28]), el([0, 0, 0, 10])])), { drags: [[80, 0, 180, 28]] });
  assert.deepEqual(chromeRects(root([], [])), { drags: [] });
  assert.deepEqual(chromeRects(null), { drags: [] });
});

test('chromeRects: a button over a drag region stays a button; a row scrolled away under it takes nothing from it', () => {
  type Box = { getBoundingClientRect: () => { left: number, top: number, width: number, height: number, right: number, bottom: number }, contains: (el: unknown) => boolean };
  const el = (l: number, t: number, w: number, h: number): Box => { const e: Box = { getBoundingClientRect: () => ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h }), contains: (o) => o === e }; return e; };
  const strip = el(50, 0, 200, 30), hide = el(60, 4, 28, 20), wide = el(200, 0, 50, 30), under = el(100, 10, 40, 40);
  const hit = (x: number, y: number) => [hide, wide].find((b) => { const r = b.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; }) ?? strip;
  const root = { querySelectorAll: (sel: string) => (sel === 'm-drag-region' ? [strip] : [hide, wide, under]), getRootNode: () => ({ elementFromPoint: hit }) } as unknown as Element;
  assert.deepEqual(chromeRects(root).drags, [[50, 0, 10, 30], [88, 0, 112, 30], [60, 0, 28, 4], [60, 24, 28, 6]]);
});

test('applyChanges leaves the old values alone', () => {
  const raw = { a: 1, favicons: { x: 1 } };
  const next = applyChanges(raw, { a: { newValue: 2 }, b: { newValue: null }, favicons: { newValue: {} } }, { set: { y: 2 } });
  assert.deepEqual(raw, { a: 1, favicons: { x: 1 } });
  assert.deepEqual(next, { a: 2, b: null, favicons: { x: 1, y: 2 } });
});

test('hitRects: what takes the pointer over the slot, boxes inside others left out', () => {
  // A stand-in for the overlay's elements: what hitRects reads of them.
  type FakeEl = { localName: string, children: FakeEl[], getBoundingClientRect: () => { left: number, top: number, right: number, bottom: number, width: number, height: number }, style: HitStyle };
  const el = (name: string, r: number[], style: Partial<HitStyle> = {}, children: FakeEl[] = []): FakeEl => ({
    localName: name, children,
    getBoundingClientRect: () => ({ left: r[0], top: r[1], right: r[0] + r[2], bottom: r[1] + r[3], width: r[2], height: r[3] }),
    style: { pointerEvents: 'auto', visibility: 'visible', ...style },
  });
  const slot = { left: 260, top: 8, right: 1272, bottom: 792 };
  const row = el('a', [400, 120, 300, 30]);
  const palette = el('div', [380, 100, 520, 400], {}, [row]);
  const tree = el('div', [0, 0, 1280, 800], {}, [
    el('m-page', [260, 8, 1012, 784]),
    el('aside', [0, 0, 260, 800]), // beside the slot
    el('div', [250, 0, 30, 800], { pointerEvents: 'none' }), // a shadow
    el('div', [300, 300, 50, 50], { visibility: 'hidden' }),
    palette,
    el('template', [0, 0, 1280, 800]),
  ]);
  const getStyle = (e: Element) => (e as unknown as FakeEl).style;
  assert.deepEqual(hitRects((tree as unknown as Element), slot, { getStyle }), { rects: [[380, 100, 520, 400]], all: false });
  // A layer over the whole window with a backdrop of the same size (Arcadia's palette): in Margin's own window the
  // layer, once; over a browser's window none of it (a press on the page reaches it, and closes the palette).
  const layer = el('div', [0, 0, 1280, 800], {}, [el('button', [0, 0, 1280, 800]), el('div', [380, 100, 520, 60])]);
  const withLayer = el('div', [0, 0, 1280, 800], {}, [el('m-page', [260, 8, 1012, 784]), el('m-if', [0, 0, 0, 0], {}, [layer])]);
  assert.deepEqual(hitRects((withLayer as unknown as Element), slot, { getStyle, keepEqual: true }), { rects: [[0, 0, 1280, 800]], all: false });
  assert.deepEqual(hitRects((withLayer as unknown as Element), slot, { getStyle }), { rects: [], all: false });
  // The layer from the sidebar's edge (the sidebar the person's while the bar is open, 2026-11-27): the same, over the
  // page area alone.
  const moved = el('div', [260, 0, 1020, 800], {}, [el('button', [260, 0, 1020, 800]), el('div', [380, 100, 520, 60])]);
  const withMoved = el('div', [0, 0, 1280, 800], {}, [el('m-page', [260, 8, 1012, 784]), el('aside', [0, 0, 260, 800]), el('m-if', [0, 0, 0, 0], {}, [moved])]);
  assert.deepEqual(hitRects((withMoved as unknown as Element), slot, { getStyle, keepEqual: true }), { rects: [[260, 0, 1020, 800]], all: false });
  assert.deepEqual(hitRects((withMoved as unknown as Element), slot, { getStyle }), { rects: [], all: false });
  const many = el('div', [0, 0, 1280, 800], {}, Array.from({ length: 70 }, (_, i) => el('b', [300 + i * 10, 100, 5, 5])));
  assert.deepEqual(hitRects((many as unknown as Element), slot, { getStyle }), { rects: [], all: true });
});

test('hitRects: a split\'s dividers take the pointer, none while the preview card is up over the split (its page the card\'s)', () => {
  type FakeEl = { localName: string, children: FakeEl[], attrs: Set<string>, hasAttribute: (n: string) => boolean, getBoundingClientRect: () => { left: number, top: number, right: number, bottom: number, width: number, height: number }, style: HitStyle };
  const el = (name: string, r: number[], children: FakeEl[] = [], attrs: string[] = []): FakeEl => {
    const set = new Set(attrs);
    return {
      localName: name, children, attrs: set, hasAttribute: (n) => set.has(n),
      getBoundingClientRect: () => ({ left: r[0], top: r[1], right: r[0] + r[2], bottom: r[1] + r[3], width: r[2], height: r[3] }),
      style: { pointerEvents: 'auto', visibility: 'visible' },
    };
  };
  const getStyle = (e: Element) => (e as unknown as FakeEl).style;
  const slot = { left: 260, top: 8, right: 1272, bottom: 792 };
  const stacked = (attrs: string[]) => el('div', [0, 0, 1280, 800], [el('m-page', [260, 8, 1012, 784], [el('m-pane', [260, 8, 1012, 340]), el('m-divider', [260, 348, 1012, 52]), el('m-pane', [260, 400, 1012, 392])], attrs)]);
  assert.deepEqual(hitRects((stacked([]) as unknown as Element), slot, { getStyle }), { rects: [[260, 348, 1012, 52]], all: false }, 'the band is Margin\'s');
  assert.deepEqual(hitRects((stacked(['m-card-clip']) as unknown as Element), slot, { getStyle }), { rects: [], all: false }, 'a card up: the band under its page never Margin\'s');
});

test('hitRects: a box counts only as far as the ancestors that clip it show it, as CSS clips', () => {
  type FakeEl = { localName: string, children: FakeEl[], getBoundingClientRect: () => { left: number, top: number, right: number, bottom: number, width: number, height: number }, style: HitStyle };
  const el = (name: string, r: number[], style: Partial<HitStyle> = {}, children: FakeEl[] = []): FakeEl => ({
    localName: name, children,
    getBoundingClientRect: () => ({ left: r[0], top: r[1], right: r[0] + r[2], bottom: r[1] + r[3], width: r[2], height: r[3] }),
    style: { pointerEvents: 'auto', visibility: 'visible', ...style },
  });
  const getStyle = (e: Element) => (e as unknown as FakeEl).style;
  const slot = { left: 260, top: 8, right: 1272, bottom: 792 };
  const hits = (children: FakeEl[]) => hitRects((el('div', [0, 0, 1280, 800], {}, [el('m-page', [260, 8, 1012, 784]), ...children]) as unknown as Element), slot, { getStyle });
  // A space swipe: the sidebar clips, its list slid 200 px to the right, under the page (2026-11-20: its 80 rows
  // made `all`, and Margin.app covered the page for the whole swipe).
  const rows = Array.from({ length: 80 }, (_, i) => el('div', [208, 40 + i * 9, 252, 8]));
  const slid = (overflow: Partial<HitStyle>) => [el('aside', [0, 0, 260, 800], overflow, [el('div', [200, 0, 260, 800], { transform: 'matrix(1, 0, 0, 1, 200, 0)', pointerEvents: 'none' }, rows)])];
  assert.deepEqual(hits(slid({ overflowX: 'clip', overflowY: 'clip' })), { rects: [], all: false });
  assert.deepEqual(hits(slid({ overflowX: 'hidden', overflowY: 'auto' })), { rects: [], all: false });
  assert.deepEqual(hits(slid({ contain: 'paint' })), { rects: [], all: false });
  assert.deepEqual(hits(slid({})), { rects: [], all: true }, 'nothing clips: every row over the page counts');
  // A swipe whose rows reach the sidebar's edges (a theme's `--m-swipe-bleed`: ui/behaviors/swipe.ts)
  // clips with a clip-path past its box, not overflow: its rows slid under the page are nothing there either
  // (2026-12-10: they counted, and Margin.app's catch fill shaded the hosted page in their shape for the whole swipe).
  // The space's head and its list each slide (two parts), one row of each 18 px into the page.
  const bled = (shape: string) => hits([el('div', [0, 0, 246, 800], { clipPath: shape, pointerEvents: 'none' }, [
    el('div', [150, 160, 246, 30], { transform: 'matrix(1, 0, 0, 1, 134, 0)' }),
    el('div', [150, 200, 246, 600], { transform: 'matrix(1, 0, 0, 1, 134, 0)', pointerEvents: 'none', position: 'relative' }, [
      el('div', [150, 240, 246, 28]), el('div', [150, 300, 246, 28], { position: 'absolute' }),
    ]),
  ])]);
  assert.deepEqual(bled('inset(0px -14px 0px -16px)'), { rects: [], all: false }, 'cut at the bleed, short of the page');
  assert.deepEqual(bled('inset(0px -32px 0px -16px)'), { rects: [[150, 160, 128, 30], [150, 240, 128, 28], [150, 300, 128, 28]], all: false }, 'as far as the bleed shows them');
  assert.deepEqual(bled('none'), { rects: [[150, 160, 246, 30], [150, 240, 246, 28], [150, 300, 246, 28]], all: false }, 'no clip: as they are');
  assert.deepEqual(bled('path("M0 0H10V10Z")'), { rects: [[150, 160, 246, 30], [150, 240, 246, 28], [150, 300, 246, 28]], all: false }, 'a shape not told: as they are');
  // A fixed box inside a clip-path is clipped too (overflow wouldn't clip it).
  assert.deepEqual(hits([el('div', [0, 0, 260, 800], { clipPath: 'inset(0px)', pointerEvents: 'none' }, [el('div', [200, 100, 200, 50], { position: 'fixed' })])]), { rects: [], all: false });
  // Boxes are reported as far as they're shown (not cut to the slot); a clipping box over the slot that passes the
  // pointer through, as the sidebars around the page do not, so only what's inside it shows here.
  const through: Partial<HitStyle> = { pointerEvents: 'none' };
  // Only along the axis that clips: overflow-x clipped, y visible, a box spilling right and down is cut at the sidebar's right edge only.
  assert.deepEqual(hits([el('aside', [0, 0, 300, 400], { overflowX: 'clip', ...through }, [el('div', [100, 300, 400, 200])])]), { rects: [[100, 300, 200, 200]], all: false });
  // Part of it shown: only that part.
  assert.deepEqual(hits([el('aside', [0, 0, 300, 800], { overflowX: 'hidden', overflowY: 'hidden', ...through }, [el('div', [200, 100, 200, 50])])]), { rects: [[200, 100, 100, 50]], all: false });
  // Through two clipping ancestors: both cut it.
  assert.deepEqual(hits([el('div', [0, 0, 320, 800], { overflowX: 'clip', overflowY: 'clip', ...through }, [el('div', [0, 0, 1000, 200], { overflowX: 'clip', overflowY: 'clip', ...through }, [el('b', [100, 100, 600, 400])])])]), { rects: [[100, 100, 220, 100]], all: false });
  // A menu positioned `absolute` whose containing block is above the clipping sidebar escapes its clip, whole.
  const menu = el('div', [200, 100, 300, 200], { position: 'absolute' });
  assert.deepEqual(hits([el('aside', [0, 0, 260, 800], { overflowX: 'clip', overflowY: 'clip' }, [el('div', [0, 0, 260, 800], {}, [menu])])]), { rects: [[200, 100, 300, 200]], all: false });
  // ...but not when the sidebar (or a box between) is its containing block.
  assert.deepEqual(hits([el('aside', [0, 0, 300, 800], { overflowX: 'clip', overflowY: 'clip', position: 'relative', ...through }, [menu])]), { rects: [[200, 100, 100, 200]], all: false });
  assert.deepEqual(hits([el('aside', [0, 0, 300, 800], { overflowX: 'clip', overflowY: 'clip', ...through }, [el('div', [0, 0, 300, 800], { position: 'relative', ...through }, [menu])])]), { rects: [[200, 100, 100, 200]], all: false });
  // A clip below the containing block: still escaped (the menu's containing block, the sidebar, doesn't clip).
  assert.deepEqual(hits([el('aside', [0, 0, 260, 800], { position: 'relative' }, [el('div', [0, 0, 260, 800], { overflowX: 'hidden', overflowY: 'hidden' }, [menu])])]), { rects: [[200, 100, 300, 200]], all: false });
  // `fixed`: escapes every clip, a positioned one too, unless a transform (or filter, containment...) holds it.
  const pop = el('div', [200, 100, 300, 200], { position: 'fixed' });
  assert.deepEqual(hits([el('aside', [0, 0, 300, 800], { overflowX: 'clip', overflowY: 'clip', position: 'relative', ...through }, [pop])]), { rects: [[200, 100, 300, 200]], all: false });
  assert.deepEqual(hits([el('aside', [0, 0, 300, 800], { overflowX: 'clip', overflowY: 'clip', transform: 'matrix(1, 0, 0, 1, 0, 0)', ...through }, [pop])]), { rects: [[200, 100, 100, 200]], all: false });
  assert.deepEqual(hits([el('aside', [0, 0, 300, 800], { overflowX: 'clip', overflowY: 'clip', willChange: 'transform', ...through }, [pop])]), { rects: [[200, 100, 100, 200]], all: false });
  // An in-flow child of an escaped menu: clipped as the menu is (not at all), and inside it, so left out.
  assert.deepEqual(hits([el('aside', [0, 0, 260, 800], { overflowX: 'clip', overflowY: 'clip' }, [el('div', [200, 100, 300, 200], { position: 'absolute' }, [el('a', [210, 110, 280, 30])])])]), { rects: [[200, 100, 300, 200]], all: false });
  // Deep in a long list that scrolls (every clip around its rows shut to the slot, none holding `fixed`), a row's
  // `fixed` box still escapes to the page: the walk never skips such a list for its clips alone (2026-12-08).
  const listed = (style: Partial<HitStyle>) => [el('aside', [0, 0, 260, 800], {}, [el('div', [0, 40, 260, 700], { overflowX: 'hidden', overflowY: 'auto', ...style }, [
    ...Array.from({ length: 300 }, (_, i) => el('div', [8, 40 + i * 30 - 4000, 244, 28], {}, [el('span', [12, 44 + i * 30 - 4000, 200, 20])])),
    el('div', [8, 400, 244, 28], {}, [el('div', [8, 400, 244, 28], {}, [el('div', [240, 380, 320, 160], { position: 'fixed' })])]),
  ])])];
  assert.deepEqual(hits(listed({})), { rects: [[240, 380, 320, 160]], all: false });
  assert.deepEqual(hits(listed({ transform: 'matrix(1, 0, 0, 1, 0, 0)' })), { rects: [], all: false }, 'held by the list: cut at its edge, off the slot');
});

test('one change said in several parts is drawn once, all of it there; a state without its icons keeps the ones it has', () => {
  const b = bridge();
  const icons = { 'https://a.example': { data: 'data:image/png;base64,iVBORw0KGgoAAAA=', href: '', at: 1 } };
  const host = createAppHost({ hello: hello({ host: 'app-window', pageHosted: true, pageSlides: false, pageState: 'shown' }), post: b.post });
  const drawn: unknown[] = [];
  host.onState(() => drawn.push([host.pageHosted, host.pageSlides, host.pageState]));
  host.together(() => {
    host.receive({ type: 'pageHosted', on: false });
    host.receive({ type: 'pageSlides', on: true });
    host.receive({ type: 'pageState', state: 'empty', label: null });
  });
  assert.deepEqual(drawn, [[false, true, 'empty']]);
  host.together(() => host.receive({ type: 'pageHosted', on: false }));
  assert.equal(drawn.length, 1, 'nothing changed: nothing drawn');
  host.receive({ type: 'pageHosted', on: true });
  assert.equal(drawn.length, 2, 'alone: at once, as before');
  // (margin-core's state, its `favicons` only when they changed: MarginWindowController `sendState`.)
  const state = stored();
  host.receive({ type: 'state', state: { ...state, favicons: icons } });
  assert.deepEqual(host.getState()!.favicons, icons);
  const { favicons: _none, ...rest } = { ...state, favicons: {} };
  host.receive({ type: 'state', state: rest });
  assert.deepEqual(host.getState()!.favicons, icons, 'not said: kept');
  host.receive({ type: 'state', state: { ...rest, favicons: {} } });
  assert.deepEqual(host.getState()!.favicons, {}, 'said to be none: none');
});

test('dist/app is up to date with app/shared/host and extension/ (run `npm run build`)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'margin-app-test-'));
  try {
    buildApp(tmp);
    assert.deepEqual(readdirSync(join(root, 'dist/app')).sort(), [...APP_FILES, PICTURES_DIR].sort());
    assert.deepEqual(readdirSync(join(root, 'dist/app', PICTURES_DIR)).sort(), readdirSync(join(tmp, PICTURES_DIR)).sort(), 'the theme store’s pictures');
    for (const f of APP_FILES) assert.ok(readFileSync(join(tmp, f)).equals(readFileSync(join(root, 'dist/app', f))), `dist/app/${f} is stale`);
    const js = readFileSync(join(tmp, 'overlay.js'), 'utf8');
    assert.ok(js.includes('name:"safari"') && !js.includes('name:"chrome"'), 'Safari\'s profile, only');
    assert.doesNotMatch(js, /\bimport\s*\(|importScripts|fetch\(/, 'one script, nothing loaded');
    assert.match(readFileSync(join(tmp, 'overlay.html'), 'utf8'), /<script src="overlay.js" defer><\/script>/);
    // Every built-in theme's package beside the page, for Margin.app to hand its window when one is chosen.
    assert.deepEqual([...BUILTIN_THEMES], [...PACKAGE_THEMES], 'the same built-ins as the extension');
    for (const id of BUILTIN_THEMES) {
      const pkg = JSON.parse(readFileSync(join(tmp, builtinThemeFile(id)), 'utf8'));
      assert.equal(pkg.id, id);
      assert.equal(JSON.parse(pkg.manifest).id, id);
      assert.ok(typeof pkg.html === 'string' && typeof pkg.css === 'string' && typeof pkg.files === 'object');
      // What the page would make of it, worked out by the build: the very same, whatever the page is given (`clean`).
      const files = Object.fromEntries(Object.entries(pkg.files as Record<string, string>).map(([path, data]) => [path, new Uint8Array(Buffer.from(data, 'base64'))]));
      const made = cleanTheme({ ...pkg, files });
      assert.ok(made.ok, id);
      assert.deepEqual(JSON.parse(readFileSync(join(tmp, cleanThemeFile(id)), 'utf8')), JSON.parse(JSON.stringify({ manifest: made.manifest, tree: made.tree, css: made.css })), `${id}: as the page cleans it`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('dist/app/arcadia.js: Arcadia\'s package for the overlay to fall back on, as a theme message, passing every check', async () => {
  const text = readFileSync(join(root, 'dist/app/arcadia.js'), 'utf8');
  const m = /^\/\/[^\n]*\nglobalThis\.marginFallbackTheme = (\{[\s\S]*\});\n$/.exec(text);
  assert.ok(m, 'one assignment, nothing else');
  const pkg = JSON.parse(m[1]);
  assert.equal(pkg.id, 'arcadia');
  assert.deepEqual(Object.keys(pkg).sort(), ['css', 'files', 'html', 'id', 'manifest']);
  assert.equal(pkg.manifest, readFileSync(join(root, 'app/shared/ui/themes/arcadia/theme.json'), 'utf8'));
  const { sanitizeTheme, checkPackage } = await import('../app/shared/ui/theme-loader.ts');
  assert.deepEqual(checkPackage({ ...pkg, files: Object.fromEntries(Object.entries(pkg.files).map(([k, v]) => [k, new Uint8Array(Buffer.from(String(v), 'base64'))])) }), []);
  const r = sanitizeTheme({ ...pkg, files: Object.keys(pkg.files) });
  assert.deepEqual([r.errors, r.removed], [[], []]);
});

test('the app host and themes: the index from the hello and `themes`; Import, a kept theme and Remove (only once its prompt says Remove) go to the app', async () => {
  const b = bridge();
  const got: string[] = [];
  const host = createAppHost({ hello: hello({ themes: [{ id: 'mine', name: 'Mine', version: '1.0.0' }] }), post: b.post, onMessage: (m) => got.push(m.type) });
  assert.deepEqual(host.userThemes.map((e) => e.id), ['mine']);
  assert.deepEqual(host.platform.features.userThemes, host.userThemes);
  host.receive({ type: 'themes', list: [] });
  assert.deepEqual(host.userThemes, []);
  host.receive({ type: 'themes', list: 'evil' });
  assert.deepEqual(host.userThemes, [], 'not a list: ignored');
  host.receive({ type: 'themeFile', kind: 'zip', zip: '' });
  assert.deepEqual(got, ['themes', 'themeFile'], 'a list, and what the picker read, go to the overlay too');
  const performed = () => b.posts.filter((p) => p.op === 'perform').map((p) => [p.name, p.arg]);
  assert.equal(host.perform('theme.import'), true);
  assert.equal(host.perform('theme.save', {}), false, 'no value');
  assert.equal(host.perform('theme.save', { value: { format: 2, id: 'mine' } }), true);
  host.perform('prompt', { id: 'remove-theme:mine', action: 'cancel' });
  host.perform('prompt', { id: 'remove-theme:../x', action: 'remove' });
  host.perform('prompt', { id: 'remove-theme:mine', action: 'remove' });
  // Load Unpacked (docs/THEME-STORE.md §1): the folder picker; a save linking the folder just picked, or storing a linked
  // folder's theme again (only under a theme's id); Unlink with a theme's id only. Never a path from the page.
  assert.equal(host.perform('theme.link', { path: '/etc' }), true);
  assert.equal(host.perform('theme.save', { value: { format: 2, id: 'mine' }, linked: true, path: '/etc' }), true);
  assert.equal(host.perform('theme.save', { value: { format: 2, id: 'mine' }, link: 'mine' }), true);
  assert.equal(host.perform('theme.save', { value: { format: 2, id: 'mine' }, link: '../evil' }), true, 'a bad link: a plain save');
  // (`space`: the theme store's, which alone uses it then: only in Margin's own window. This is a copy's overlay.)
  assert.equal(host.perform('theme.save', { value: { format: 2, id: 'mine' }, space: 'work' }), true);
  assert.equal(host.perform('theme.unlink', { id: 'mine' }), true);
  assert.equal(host.perform('theme.unlink', { id: '../x' }), false);
  assert.equal(host.perform('theme.unlink', {}), false);
  await tick();
  assert.deepEqual(performed(), [['theme.import', null], ['theme.save', { value: { format: 2, id: 'mine' } }], ['theme.remove', { id: 'mine' }],
    ['theme.link', null], ['theme.save', { value: { format: 2, id: 'mine' }, linked: true }], ['theme.save', { value: { format: 2, id: 'mine' }, link: 'mine' }],
    ['theme.save', { value: { format: 2, id: 'mine' } }], ['theme.save', { value: { format: 2, id: 'mine' } }], ['theme.unlink', { id: 'mine' }]]);
  host.destroy();
  const own = bridge();
  const window = createAppHost({ hello: hello({ host: 'app-window' }), post: own.post });
  const value = { format: 2, id: 'mine' };
  window.perform('theme.save', { value, space: 'work' });
  window.perform('theme.save', { value, space: 7 });
  window.perform('theme.save', { value, link: 'mine', space: 'work' });
  await tick();
  assert.deepEqual(own.posts.filter((p) => p.name === 'theme.save').map((p) => p.arg), [{ value, space: 'work' }, { value }, { value, link: 'mine' }], 'a linked folder read again: whoever uses it, no space');
  window.destroy();
});


test("the app host in Margin's own window: the opening item's app (its bundle id, for the loader's icon) from the hello and `pageState`, only while loading; the icon looked up in the apps the app listed", () => {
  const b = bridge();
  const notes = 'data:image/png;base64,iVBORw0KGgo=';
  const apps = [{ bundleId: 'com.apple.Notes', name: 'Notes', icon: notes }, { bundleId: 'com.apple.Safari', name: 'Safari', icon: null }];
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', apps }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.equal(host.pageOpeningBundleId, null, 'nothing opening: none');
  host.receive({ type: 'pageHosted', on: true });
  host.receive({ type: 'pageState', state: 'loading', label: 'Notes', bundleId: 'com.apple.Notes' });
  assert.deepEqual([host.pageOpening, host.pageOpeningBundleId], ['Notes', 'com.apple.Notes']);
  const ui = () => ({ windowId: W, mode: host.mode, pageOpening: host.pageState === 'loading' ? { name: host.pageOpening ?? '', bundleId: host.pageOpeningBundleId } : null });
  assert.equal(buildViewModel({ state: host.getState() as any, ui: ui(), platform: host.platform }).pageLoader?.icon, notes, "the view model's loader: the app's icon from the list the hello had");
  const said = emits;
  host.receive({ type: 'pageState', state: 'loading', label: 'Notes', bundleId: 'com.apple.Notes' });
  assert.equal(emits, said, 'said again as it is: nothing drawn again');
  host.receive({ type: 'pageState', state: 'loading', label: 'Notes', bundleId: 'com.apple.Safari' });
  assert.deepEqual([host.pageOpeningBundleId, emits], ['com.apple.Safari', said + 1], 'another app, the same name: drawn again');
  host.receive({ type: 'pageState', state: 'loading', label: 'Notes', bundleId: '../../etc' });
  assert.equal(host.pageOpeningBundleId, null, 'not a bundle id: none');
  host.receive({ type: 'pageState', state: 'loading', label: 'Notes', bundleId: 'com.apple.Notes' });
  host.receive({ type: 'pageState', state: 'shown', label: null, bundleId: 'com.apple.Notes' });
  assert.deepEqual([host.pageState, host.pageOpeningBundleId], ['shown', null], 'shown: none kept');
  const started = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageHosted: true, pageState: 'loading', pageOpening: 'Notes', pageOpeningBundleId: 'com.apple.Notes' }), post: b.post });
  assert.equal(started.pageOpeningBundleId, 'com.apple.Notes', 'a page loaded again mid-open: its hello has it');
  const idle = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageState: 'shown', pageOpeningBundleId: 'com.apple.Notes' }), post: b.post });
  assert.equal(idle.pageOpeningBundleId, null, '… only while loading');
});

test("the app host in Margin's own window: the browser's copy slow (`slow` while `loading`): said, drawn again; never at the start or otherwise", () => {
  // (docs/LINK-RESILIENCE.md §1 rule 8.)
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageHosted: true, pageState: 'loading', pageOpening: 'Docs', pageSlow: true }), post: b.post });
  assert.equal(host.pageSlow, true, 'from the hello (a page loaded while it waits)');
  let changes = 0;
  host.onState(() => { changes += 1; });
  host.receive({ type: 'pageState', state: 'loading', label: 'Docs', bundleId: 'com.apple.Safari' });
  assert.equal(host.pageSlow, false);
  assert.equal(changes, 1, 'drawn again: no longer slow');
  host.receive({ type: 'pageState', state: 'loading', label: 'Docs', bundleId: 'com.apple.Safari', slow: true });
  assert.equal(host.pageSlow, true);
  assert.equal(changes, 2, 'drawn again: slow alone changed');
  host.receive({ type: 'pageState', state: 'loading', label: 'Docs', bundleId: 'com.apple.Safari', slow: true });
  assert.equal(changes, 2, 'the same: nothing');
  host.receive({ type: 'pageState', state: 'shown', slow: true });
  assert.equal(host.pageSlow, false, 'shown: never slow');
  host.receive({ type: 'pageState', state: 'loading', label: 'Getting you started', starting: true, slow: true });
  assert.equal(host.pageSlow, false, "Margin's start: never the copy's slowness");
  host.receive({ type: 'pageState', state: 'loading', label: 'Docs', slow: 'yes' });
  assert.equal(host.pageSlow, false, 'only a true');
});

test("the app host in Margin's own window: the start screen held up (`stuck` with `starting`), its two choices the app's to run; nothing held up otherwise", async () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', pageState: 'loading', pageOpening: 'Getting you started', pageStarting: true, pageStuck: 'Safari is taking longer than usual to start.' }), post: b.post });
  assert.equal(host.pageStarting, true);
  assert.equal(host.pageStuck, 'Safari is taking longer than usual to start.', 'from the hello (a page loaded while held up)');
  let changes = 0;
  host.onState(() => { changes += 1; });
  host.receive({ type: 'pageState', state: 'loading', label: 'Getting you started', starting: true });
  assert.equal(host.pageStuck, null, 'no longer held up');
  assert.equal(changes, 1, 'drawn again');
  host.receive({ type: 'pageState', state: 'loading', label: 'Getting you started', starting: true, stuck: 'x'.repeat(500) });
  assert.equal((host.pageStuck as string | null)?.length, 300, 'what the app says, cut at 300 characters');
  assert.equal(host.perform('startup.retry'), true);
  assert.equal(host.perform('startup.skip'), true);
  await Promise.resolve();
  assert.deepEqual(b.posts.filter((p) => p.op === 'perform').map((p) => p.name), ['startup.retry', 'startup.skip'], 'each asked of the app');
  host.receive({ type: 'pageState', state: 'loading', label: 'Notes', stuck: 'held' });
  assert.equal(host.pageStuck, null, 'not starting: never held up, whatever is said');
  assert.equal(host.perform('startup.retry'), false, 'not starting: its choices refused');
  const browserPage = createAppHost({ hello: hello({ pageState: 'loading', pageStarting: true, pageStuck: 'held' }), post: bridge().post });
  assert.equal(browserPage.perform('startup.skip'), false, 'over a browser (not Margin\'s own window): never');
});

// An app with only minimized windows (Tirth, 2026-12-03; margin-core session/minimized.rs): `minimized`, its name and
// app, `pageRestorable` only while the card is up and its window can be brought back; its Show it here asked of the app
// only then.
test("the app host in Margin's own window: the minimized card, whether it can be brought back, and its Show it here", async () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageState: 'minimized', pageOpening: 'TextEdit', pageOpeningBundleId: 'com.apple.TextEdit', pageRestorable: true }), post: b.post });
  assert.deepEqual([host.pageState, host.pageOpening, host.pageOpeningBundleId, host.pageRestorable], ['minimized', 'TextEdit', 'com.apple.TextEdit', true], 'its hello has the card');
  assert.equal(host.perform('minimized.restore'), true, 'Show it here: asked of the app');
  await Promise.resolve();
  assert.deepEqual(b.posts.filter((p) => p.op === 'perform').map((p) => p.name), ['minimized.restore']);
  host.receive({ type: 'pageState', state: 'minimized', label: 'TextEdit', bundleId: 'com.apple.TextEdit' });
  assert.equal(host.pageRestorable, false, "can't be brought back: no Show it here");
  assert.equal(host.perform('minimized.restore'), false, '… refused');
  host.receive({ type: 'pageState', state: 'minimized', label: 'TextEdit', restorable: true });
  assert.equal(host.pageRestorable, true);
  host.receive({ type: 'pageState', state: 'loading', label: 'TextEdit', restorable: true });
  assert.deepEqual([host.pageState, host.pageRestorable], ['loading', false], 'only while the card is up');
  assert.equal(host.perform('minimized.restore'), false, 'not minimized: refused');
  const browserPage = createAppHost({ hello: hello({ pageState: 'minimized', pageOpening: 'TextEdit', pageRestorable: true }), post: bridge().post });
  assert.equal(browserPage.perform('minimized.restore'), false, "over a browser (not Margin's own window): never");
});

// An app open outside Margin, a window of the person's that its open would have taken (Tirth, 2026-12-07; margin-core
// session/outside.rs): `outside`, its name and app; its Open in Margin asked of the app only while the card is up.
test("the app host in Margin's own window: the outside card and its Open in Margin", async () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageState: 'outside', pageOpening: 'Notes', pageOpeningBundleId: 'com.apple.Notes' }), post: b.post });
  assert.deepEqual([host.pageState, host.pageOpening, host.pageOpeningBundleId, host.pageRestorable, host.launcher], ['outside', 'Notes', 'com.apple.Notes', false, false], 'its hello has the card');
  assert.equal(host.perform('outside.take'), true, 'Open in Margin: asked of the app');
  assert.equal(host.outsideActivates, false);
  const desktop = createAppHost({ hello: hello({ host: 'app-window', pageState: 'outside', outsideActivates: true }), post: bridge().post });
  assert.equal(desktop.outsideActivates, true);
  // A split's panes as tiles in Margin's Space (the single-Space route): said by the hello alone, never over a browser.
  assert.equal(host.paneTiles, false);
  assert.equal(createAppHost({ hello: hello({ host: 'app-window', paneTiles: true }), post: bridge().post }).paneTiles, true);
  assert.equal(createAppHost({ hello: hello({ paneTiles: true }), post: bridge().post }).paneTiles, false);
  assert.equal(host.perform('minimized.restore'), false, 'not the minimized card: no Show it here');
  await Promise.resolve();
  assert.deepEqual(b.posts.filter((p) => p.op === 'perform').map((p) => p.name), ['outside.take']);
  host.receive({ type: 'pageState', state: 'outside', label: 'Notes', bundleId: 'com.apple.Notes', restorable: true });
  assert.equal(host.pageRestorable, false, 'never restorable');
  host.receive({ type: 'pageState', state: 'loading', label: 'Notes' });
  assert.equal(host.perform('outside.take'), false, 'the card gone: refused');
  const browserPage = createAppHost({ hello: hello({ pageState: 'outside', pageOpening: 'Notes' }), post: bridge().post });
  assert.equal(browserPage.perform('outside.take'), false, "over a browser (not Margin's own window): never");
});

// An item that couldn't be shown (margin-core session/failed.rs): `failed`, its name, app and why; its button asked of the
// app only while it's up, and what macOS has in the way only by the whys it knows.
test("the app host in Margin's own window: the card of an item that couldn't be shown, why, and what its button asks", async () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen', pageState: 'failed', pageOpening: 'Notes', pageOpeningBundleId: 'com.apple.Notes', pageWhy: 'window' }), post: b.post });
  assert.deepEqual([host.pageState, host.pageOpening, host.pageWhy, host.launcher], ['failed', 'Notes', 'window', false], 'its hello has the card, no launcher over it');
  assert.equal(host.perform('failed.retry'), true);
  assert.equal(host.perform('failed.fix', { why: 'accessibility', stray: 1 }), true);
  assert.equal(host.perform('failed.fix', { why: 'window' }), false, 'nothing of macOS\'s');
  assert.equal(host.perform('browser.fix', { browser: 'chrome', action: 'show' }), true, 'a browser asking something shown');
  await Promise.resolve();
  assert.deepEqual(b.posts.filter((p) => p.op === 'perform').map((p) => [p.name, p.arg ?? null]), [['failed.retry', null], ['failed.fix', { why: 'accessibility' }], ['browser.fix', { browser: 'chrome', action: 'show' }]]);
  let emitted = 0;
  host.onState(() => { emitted++; });
  host.receive({ type: 'pageState', state: 'failed', label: 'Notes', bundleId: 'com.apple.Notes', why: 'ended' });
  assert.deepEqual([host.pageWhy, emitted], ['ended', 1], 'another why alone is news');
  host.receive({ type: 'pageState', state: 'outside', label: 'Chrome', bundleId: 'com.google.Chrome', why: 'quitting' });
  assert.deepEqual([host.pageState, host.pageWhy], ['outside', 'quitting']);
  host.receive({ type: 'pageState', state: 'failed', label: 'Notes', why: '<b>' });
  assert.equal(host.pageWhy, null, 'a code only');
  host.receive({ type: 'pageState', state: 'loading', label: 'Notes', why: 'window' });
  assert.deepEqual([host.pageWhy, host.perform('failed.retry')], [null, false], 'only while the card is up');
});

// The profiles' names Margin.app tells (M2.10: a space's tooltip shows its profile): kept as the platform's
// `profileNames`, drawn again; what isn't them, ignored.
test('the app host: the profiles\' names as told (`profiles`), for the view model', () => {
  const b = bridge();
  let emitted = 0;
  const host = createAppHost({ hello: hello(), post: b.post });
  host.onState(() => { emitted++; });
  assert.equal(host.platform.features.profileNames, undefined, 'none until told');
  host.receive({ type: 'profiles', profiles: { names: { safari: { 's-default': 'Personal' } }, fallback: { safari: 's-default' } } });
  assert.deepEqual(host.platform.features.profileNames, { names: { safari: { 's-default': 'Personal' } }, fallback: { safari: 's-default' } });
  assert.ok(emitted > 0, 'drawn again');
  host.receive({ type: 'profiles', profiles: 'evil' });
  host.receive({ type: 'profiles', profiles: { names: 5 } });
  assert.deepEqual((host.platform.features.profileNames as any).names, { safari: { 's-default': 'Personal' } }, 'not names: ignored');
});

// A switch's freeze waits for the page's word that it drew the new holes (fix/split-smooth, 2026-11-30): Margin.app's
// pushes that change the page area carry `seq`; once the frame with the highest one is on its way (two frames), the
// page says it (`drawn`), once a frame at most, and nothing when no such push came.
test('the app host: a layout push\'s number said back once its frame is on its way, once a frame, the highest', async () => {
  const b = bridge();
  const frames: (() => void)[] = [];
  const tick = async () => { const now = frames.splice(0); for (const f of now) f(); await Promise.resolve(); };
  const drawn = () => b.posts.filter((p) => p.op === 'drawn').map((p) => p.seq);
  const host = createAppHost({ hello: hello({ host: 'app-window' }), post: b.post, frame: (cb) => { frames.push(cb); } });
  host.receive({ type: 'pageHosted', on: true });
  host.receive({ type: 'pageMin', width: 400 });
  assert.equal(frames.length, 0, 'no number: no frame asked, nothing said');
  host.receive({ type: 'pageHosted', on: false, seq: 3 });
  host.receive({ type: 'pageState', state: 'shown', seq: 4 });
  assert.equal(frames.length, 1, 'one round for both');
  await tick();
  assert.deepEqual(drawn(), [], 'not after one frame: its frame is only being drawn');
  // (A push taken after the first frame: its own frame isn't on its way yet, so it waits for the next round.)
  host.receive({ type: 'paneMin', items: { a: [400, 300] }, seq: 5 });
  await tick();
  assert.deepEqual(drawn(), [4], 'after two frames: the highest taken before the first');
  await tick();
  await tick();
  assert.deepEqual(drawn(), [4, 5], 'the later one in the next round');
  await tick();
  await tick();
  assert.equal(frames.length, 0, 'nothing more taken: no frame asked');
  assert.deepEqual(drawn(), [4, 5], 'no word without a push');
  host.drawnAfter(5);
  host.drawnAfter(2);
  host.drawnAfter('6');
  host.drawnAfter(7.5);
  host.receive({ type: 'nonsense', seq: -1 });
  assert.equal(frames.length, 0, 'an old, a repeated or a bad number: nothing');
  host.drawnAfter(9); // (the overlay's own, for hostedFrame and hostedFrames)
  host.receive({ type: 'hostStrip', height: 0, seq: 8 });
  await tick();
  await tick();
  assert.deepEqual(drawn(), [4, 5, 9], 'the highest said');
  // Over a browser (not Margin's own window): never said.
  const other = bridge();
  const otherFrames: (() => void)[] = [];
  const over = createAppHost({ hello: hello(), post: other.post, frame: (cb) => { otherFrames.push(cb); } });
  over.receive({ type: 'pageHosted', on: true, seq: 1 });
  assert.equal(otherFrames.length, 0, 'over a browser: nothing');
  // Gone: a round under way says nothing.
  host.receive({ type: 'pageState', state: 'loading', seq: 10 });
  host.destroy();
  await tick();
  await tick();
  assert.deepEqual(drawn(), [4, 5, 9], 'destroyed: nothing said');
});
test("the app host in Margin's own window: the covered route's strip (`hostStrip`, Windows' Chrome and Edge) drawn as the page area's bar while hosting, its height checked", () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'windowed' }), post: bridge().post });
  let emits = 0;
  host.onState(() => { emits++; });
  host.receive({ type: 'hostStrip', height: 32 });
  assert.deepEqual(host.hostChrome, {}, 'not hosting: none');
  host.receive({ type: 'pageHosted', on: true });
  assert.deepEqual(host.hostChrome, { 'm-page': { bar: 32 } }, 'the page area\'s bar (behaviors/chrome.ts: the item shown there\'s title and site)');
  const before = emits;
  host.receive({ type: 'hostStrip', height: 32 });
  assert.equal(emits, before, 'the same: nothing drawn again');
  host.receive({ type: 'hostStrip', height: 9999 });
  assert.equal(host.hostChrome['m-page'].bar, 120, 'bounded');
  for (const height of [0, -4, 'x', null]) {
    host.receive({ type: 'hostStrip', height });
    assert.equal(host.hostChrome['m-page'], undefined, `${height}: none`);
  }
  const browser = createAppHost({ hello: hello({}), post: bridge().post });
  browser.receive({ type: 'pageHosted', on: true });
  browser.receive({ type: 'hostStrip', height: 32 });
  assert.deepEqual(browser.hostChrome, {}, 'over a browser: never');
});
test("the app host in Margin's own window: the band above a stacked pane (`hostBand`, Windows' Chrome and Edge), checked; over a browser never", () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'windowed' }), post: bridge().post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.equal(host.paneBand, 0, 'none: Safari\'s toolbar band (behaviors/split.ts)');
  host.receive({ type: 'hostBand', height: 70 });
  assert.equal(host.paneBand, 70);
  const before = emits;
  host.receive({ type: 'hostBand', height: 70 });
  assert.equal(emits, before, 'the same: nothing drawn again');
  host.receive({ type: 'hostBand', height: 9999 });
  assert.equal(host.paneBand, 200, 'bounded');
  for (const height of [0, -4, 'x', null]) {
    host.receive({ type: 'hostBand', height });
    assert.equal(host.paneBand, 0, `${height}: none`);
  }
  const browser = createAppHost({ hello: hello({}), post: bridge().post });
  browser.receive({ type: 'hostBand', height: 70 });
  assert.equal(browser.paneBand, 0, 'over a browser: never');
});
test("the app host in Margin's own window: Safari's windows without their toolbar (`hostBare`, SafariBare.swift), said once; over a browser never", () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'windowed' }), post: bridge().post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.equal(host.safariBare, false, 'until Margin.app says so: their toolbar, its band (behaviors/split.ts)');
  host.receive({ type: 'hostBare', on: true });
  assert.equal(host.safariBare, true);
  const before = emits;
  host.receive({ type: 'hostBare', on: true });
  assert.equal(emits, before, 'the same: nothing drawn again');
  for (const on of [false, 'true', 1, null]) {
    host.receive({ type: 'hostBare', on: true });
    host.receive({ type: 'hostBare', on });
    assert.equal(host.safariBare, false, `${on}: their toolbar`);
  }
  const browser = createAppHost({ hello: hello({}), post: bridge().post });
  browser.receive({ type: 'hostBare', on: true });
  assert.equal(browser.safariBare, false, 'over a browser: never');
});
test("the app host in Margin's own window: the covered strip over a split's panes side by side: each pane's own bar", () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'windowed' }), post: bridge().post });
  host.receive({ type: 'pageHosted', on: true });
  host.receive({ type: 'hostStrip', height: 21 });
  const g = { insets: { left: 8, top: 8, right: 8, bottom: 8 }, radius: 10, container: { width: 1100, height: 680 } } as any;
  host.reportLayout({ ...g, split: 'sp', panes: [{ id: 't-a', rect: [8, 8, 538, 664] }, { id: 't-b', rect: [554, 8, 538, 664] }] });
  assert.deepEqual(Object.keys(host.hostChrome).sort(), ['t-a', 't-b'], 'a bar in each pane along the top, none for the page area');
  assert.equal(host.hostChrome['t-a'].bar, 21);
  host.reportLayout(g);
  assert.deepEqual(Object.keys(host.hostChrome), ['m-page'], 'no split: the page area\'s');
});
test('toolbar reports are local to this window, tab and URL and never redraw its page', () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: bridge().post });
  const tint = host.toolbarTints!;
  const msg = { type: 'toolbarTint', tabId: 123, url: 'https://site.example/', color: '#cc0033' };
  const changes: number[] = [];
  let renders = 0;
  host.onState(() => { renders++; });
  const off = tint.onChange(id => changes.push(id));
  host.receive(msg);
  host.receive(msg);
  host.receive({ ...msg, color: 'url(https://invalid)' });
  host.receive({ ...msg, url: 'file:///bad' });
  assert.equal(tint.get(123, msg.url), msg.color);
  assert.equal(tint.get(124, msg.url), null);
  assert.equal(tint.get(123, msg.url + 'next'), null);
  assert.equal(tint.get(123, msg.url + 'next', true), msg.color);
  for (const url of ['https://other.example/', 'http://site.example/', 'https://site.example:8443/', 'https://site.example@other.example/']) {
    assert.equal(tint.get(123, url, true), null, url);
  }
  assert.equal(tint.get(124, msg.url, true), null);
  assert.deepEqual(changes, [123]);
  host.receive({ ...msg, color: '' });
  assert.equal(tint.get(123, msg.url), null);
  off();
  host.receive(msg);
  host.receive({ ...msg, url: msg.url + 'next', color: null });
  assert.equal(tint.get(123, msg.url + 'next', true), null, 'an explicit clear overrides the same-origin preview');
  assert.equal(tint.get(123, msg.url), msg.color, 'a late clear is scoped to its own document');
  assert.deepEqual(changes, [123, 123]);
  assert.equal(renders, 0);
  for (let id = 1000; id < 1130; id++) host.receive({ ...msg, tabId: id });
  assert.equal(tint.get(123, msg.url), null, 'old tabs age out');
});
test('where a tab can go: as its page said, as it was while it loads, and never off for a page that said nothing', () => {
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: bridge().post });
  const at = host.pageHistory!, url = 'https://site.example/', lit = { back: true, forward: true }, off = { back: false, forward: false };
  const changes: number[] = [];
  let renders = 0;
  host.onState(() => { renders++; });
  const stop = at.onChange((id) => changes.push(id));
  assert.deepEqual([at.get(5, url), at.get(5, url, true), at.get(null, url)], [lit, off, lit]);
  const msg = { type: 'pageHistory', tabId: 5, url, back: false, forward: false };
  host.receive(msg);
  host.receive(msg);
  for (const bad of [{ back: 1 }, { url: 'file:///x' }, { tabId: 'x' }, { forward: undefined }]) host.receive({ ...msg, ...bad });
  assert.deepEqual([at.get(5, url), at.get(6, url)], [off, lit]);
  assert.deepEqual(at.get(5, url + 'a.pdf'), { back: true, forward: false }, 'gone on to a page that says nothing');
  assert.deepEqual(at.get(5, url + 'a.pdf', true), off, 'on its way there: as it was');
  host.receive({ ...msg, back: true });
  assert.deepEqual(at.get(5, url), { back: true, forward: false });
  stop();
  host.receive(msg);
  assert.deepEqual([changes, renders], [[5, 5], 0]);
});
test('toolbar ink: black at 60% or white at 85%, the one that reads better', () => {
  for (const [bg, ink] of [['#ffffff', '#666666'], ['#000000', '#d9d9d9'], ['#242426', '#dedede'], ['#cc0033', '#f7d9e0'], ['#808080', '#ececec'], ['#f6d32d', '#625412']]) assert.equal(toolbarInk(bg), ink, bg);
});
test('toolbar text with more contrast asked for keeps 4.5:1 over site colours, including middle greys', () => {
  assert.equal(toolbarInk('var(--invalid)'), null);
  for (let i = 0; i <= 255; i++) {
    const c = i.toString(16).padStart(2, '0');
    for (const bg of ['#' + c.repeat(3), '#' + c + '0033', '#00' + c + 'ff']) {
      assert.ok(contrast(hexToRgb(bg)!, hexToRgb(toolbarInk(bg, true)!)!) >= 4.5, bg);
    }
  }
});
test("the app host in Margin's own window: the quiet loader's fills (`pageQuiet`, issue #43), each an item and a `#rrggbb` colour or none; drawn again only while loading; none over a browser", () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', mode: 'fullscreen' }), post: b.post });
  let emits = 0;
  host.onState(() => { emits++; });
  assert.equal(host.pageQuiet, null, 'none at first (never in the hello)');
  host.receive({ type: 'pageQuiet', after: 1, fills: [{ item: 't-a', color: '#1a2b3c' }] });
  assert.deepEqual(host.pageQuiet, { after: 1, fills: [{ item: 't-a', color: '#1a2b3c' }] });
  assert.equal(emits, 0, 'told before its loader: nothing drawn again for it (the state\'s push draws it)');
  host.receive({ type: 'pageState', state: 'loading', label: 'A page' });
  const before = emits;
  host.receive({ type: 'pageQuiet', after: 1, fills: [{ item: 't-a', color: '#1a2b3c' }] });
  assert.equal(emits, before, 'the same: nothing');
  host.receive({ type: 'pageQuiet', fills: null });
  assert.equal(host.pageQuiet, null, 'over');
  assert.equal(emits, before + 1, 'while loading: drawn again (the loader through at once)');
  // Each fill checked: a colour that isn't one is none; a fill with no item left out; at most 8; `after` kept within 0.2–5 s.
  host.receive({ type: 'pageQuiet', after: 99, fills: [
    { item: 't-a', color: '#FFFFFF' }, { item: 't-b', color: 'red' }, { item: 't-c', color: '#12345' }, { item: '', color: '#000000' },
    { color: '#000000' }, null, { item: 't-d', color: '#00ff7f' },
  ] });
  assert.deepEqual(host.pageQuiet, { after: 5, fills: [{ item: 't-a', color: null }, { item: 't-b', color: null }, { item: 't-c', color: null }, { item: 't-d', color: '#00ff7f' }] });
  host.receive({ type: 'pageQuiet', after: 'x', fills: Array.from({ length: 12 }, (_, i) => ({ item: `t-${i}`, color: '#000000' })) });
  const now = () => host.pageQuiet; // (read again: not narrowed by the asserts before)
  assert.equal(now()!.after, 1);
  assert.equal(now()!.fills.length, 8);
  host.receive({ type: 'pageQuiet', after: 0, fills: 'x' });
  assert.equal(host.pageQuiet, null, 'not a list: none');
  host.receive({ type: 'pageQuiet', after: 0.01, fills: [] });
  assert.deepEqual(host.pageQuiet, { after: 0.2, fills: [] });
  // Over a browser: never.
  const over = createAppHost({ hello: hello(), post: b.post });
  over.receive({ type: 'pageQuiet', after: 1, fills: [{ item: 't-a', color: '#1a2b3c' }] });
  assert.equal(over.pageQuiet, null);
});

test('clipPathBox: the box a clip-path leaves, read against the border box', () => {
  const r = { left: 100, top: 50, width: 200, height: 100 };
  assert.deepEqual(clipPathBox('inset(0px -18px 0px -16px)', r), { left: 84, top: 50, right: 318, bottom: 150 });
  assert.deepEqual(clipPathBox('inset(10px)', r), { left: 110, top: 60, right: 290, bottom: 140 });
  assert.deepEqual(clipPathBox('inset(10% 5px round 4px)', r), { left: 105, top: 60, right: 295, bottom: 140 });
  assert.deepEqual(clipPathBox('rect(0px auto 50px 20px)', r), { left: 120, top: 50, right: 300, bottom: 100 });
  assert.deepEqual(clipPathBox('xywh(10px 20px 50% 30px)', r), { left: 110, top: 70, right: 210, bottom: 100 });
  assert.deepEqual(clipPathBox('polygon(0px 2px, 50% 0px, 100% 100%)', r), { left: 100, top: 50, right: 300, bottom: 150 });
  assert.deepEqual(clipPathBox('polygon(-10px 0px, 50% -20px, 100% 100%)', r), { left: 90, top: 30, right: 300, bottom: 150 });
  assert.deepEqual(clipPathBox('circle(10px at 20px 30px)', r), { left: 110, top: 70, right: 130, bottom: 90 });
  assert.deepEqual(clipPathBox('circle(at center)', r), { left: 100, top: 50, right: 300, bottom: 150 });
  assert.deepEqual(clipPathBox('ellipse(20px 10px at 50% 50%)', r), { left: 180, top: 90, right: 220, bottom: 110 });
  // Scaled by a transform: its own size against the box on screen.
  assert.deepEqual(clipPathBox('inset(0px -10px)', r, 100, 50), { left: 80, top: 50, right: 320, bottom: 150 });
  for (const v of ['none', '', 'path("M0 0H1V1Z")', 'url(#c)', 'circle(farthest-side)', 'polygon(calc(100% - 2px) 0px, 0px 0px)', 'inset(1em)'])
    assert.equal(clipPathBox(v, r), null, v);
});

// Settings › Browser's buttons (decisions/2026-12-18-browser-settings.md): asked of Margin.app in its own window only,
// a browser's name (or Margin's own) and one of the fixes, nothing else from the page.
test("the app host in Margin's own window: Settings › Browser's fixes asked of the app, only as they should be", async () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window' }), post: b.post });
  assert.equal(host.platform.features.browserChoice, true);
  assert.equal(host.perform('browser.fix', { browser: 'chrome', action: 'extensions', path: '/etc' }), true);
  assert.equal(host.perform('browser.fix', { browser: 'edge', action: 'quit' }), true);
  assert.equal(host.perform('browser.fix', { browser: 'margin', action: 'access' }), true);
  for (const bad of [{ browser: 'chrome', action: 'rm -rf' }, { browser: '../x', action: 'quit' }, { action: 'quit' }, null]) {
    assert.equal(host.perform('browser.fix', bad), false, JSON.stringify(bad));
  }
  await Promise.resolve();
  assert.deepEqual(b.posts.filter((p) => p.op === 'perform').map((p) => [p.name, p.arg]),
    [['browser.fix', { browser: 'chrome', action: 'extensions' }], ['browser.fix', { browser: 'edge', action: 'quit' }], ['browser.fix', { browser: 'margin', action: 'access' }]]);
  const overlay = createAppHost({ hello: hello(), post: bridge().post });
  assert.equal(overlay.platform.features.browserChoice, false, 'over a browser: no Browser category');
  assert.equal(overlay.perform('browser.fix', { browser: 'chrome', action: 'quit' }), false);
  host.destroy();
});

test('what Margin’s window on the Mac reads itself, before the core, comes to it as an object, never as text', () => {
  // (Text it hands on unread: the theme's look and the page's first drawing never reached the app, 2026-12-28.)
  const own = /const OWN_BODY = new Set\(\[([^\]]+)\]\)/.exec(readFileSync(join(root, 'app/shared/host/overlay.ts'), 'utf8'))!;
  const kept = new Set([...own[1].matchAll(/'(\w+)'/g)].map((m) => m[1]));
  const shell = (file: string, from: string, to: string) => {
    const text = readFileSync(join(root, 'app/platforms/macos/shell', file), 'utf8'), start = text.indexOf(from), end = text.indexOf(to, start);
    assert.ok(start >= 0 && end > start, `${file}: ${from}`);
    return text.slice(start, end);
  };
  const window = [...shell('MarginWindowController.swift', 'func pageSaid(_ op', 'private func presentLibrary').matchAll(/if op == "(\w+)"/g)].map((m) => m[1]);
  const view = [...shell('OverlayWebView.swift', 'switch op {', 'default:').matchAll(/case "(\w+)":/g)].map((m) => m[1]);
  assert.ok(window.length >= 5 && view.length >= 5, 'both lists read');
  for (const op of [...window, ...view]) assert.ok(kept.has(op), `${op} is read by the window: it belongs in overlay.ts's OWN_BODY`);
});

test("the app host in Margin's own window: its light or dark kept till all who asked let go; each request told as it's asked and once it's over", async () => {
  const b = bridge(), asks: string[] = [];
  const host = createAppHost({
    hello: hello({ host: 'app-window' }), post: b.post,
    onAsk: (type, payload, answered) => { asks.push(`${type} ${payload.theme ?? payload.id}`); void answered.then(() => asks.push('over')); },
  });
  const holds = () => b.posts.filter((p) => p.op === 'appearance').map((p) => p.hold);
  assert.equal(host.holdAppearance(true, 'theme'), true);
  host.holdAppearance(true); // (a space of another theme coming in, meanwhile)
  host.holdAppearance(false, 'theme');
  assert.deepEqual(holds(), [true, true], 'the other still keeps it');
  host.holdAppearance(false);
  assert.deepEqual(holds(), [true, true, false]);
  const sent = host.send('setSpaceTheme', { spaceId: 'home', theme: 'aqua' });
  assert.deepEqual(asks, ['setSpaceTheme aqua'], 'before the app has it');
  await sent;
  await tick();
  assert.deepEqual(asks, ['setSpaceTheme aqua', 'over']);
  asks.length = 0;
  host.perform('prompt', { id: 'remove-theme:mine', action: 'cancel' });
  assert.deepEqual(asks, []);
  host.perform('prompt', { id: 'remove-theme:mine', action: 'remove' });
  assert.deepEqual(asks, ['theme.remove mine']);
  await tick();
  assert.deepEqual(asks, ['theme.remove mine', 'over']);
  host.destroy();
});

test('Set Up only in the app, with a known request and no path or plan from the page', () => {
  const b = bridge();
  const host = createAppHost({ hello: hello({ host: 'app-window', marginPage: 'start' }), post: b.post });
  assert.equal(host.marginPage, 'start');
  assert.equal(host.perform('import.look', { from: 'chrome', path: '/tmp', plan: {} }), true);
  assert.deepEqual(b.posts.at(-1)?.arg, { from: 'chrome' });
  assert.equal(host.perform('import.pick', { from: '../../folder' }), false);
  assert.equal(host.perform('import.file', {}), false);
  assert.equal(host.perform('import.run', { look: 'a', opensIn: 'chrome', take: { spaces: [1] } }), false);
  const overlay = createAppHost({ hello: hello({}), post: b.post });
  assert.equal(overlay.perform('import.first', { from: 'chrome' }), false);
  const seen: string[] = [];
  const off = host.onImport!(msg => seen.push(msg.step));
  host.receive({ type: 'import', step: 'sources', rows: [] });
  off();
  host.receive({ type: 'import', step: 'stopped' });
  assert.deepEqual(seen, ['sources']);
});
