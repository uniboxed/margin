// A background starting after a Safari relaunch: every tab but the one in
// front unloaded, and Safari's extension calls answered one after another
// (its main thread). The open-tab repair (background/tabs.ts
// injectIntoOpenTabs) asks each unloaded tab once; a tab's own check of its copy
// of Margin (tabs.ts ensureCurrent) runs once its window's switches have
// settled, for the tab in front only. Through background.ts's own listeners.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser } from './fake-browser.ts';
import { elapse, untilOr } from './support/wait.ts';

// A listener, called with whatever its event gives.
type Listener = (...args: any[]) => unknown;
const listeners: Record<string, Listener[]> = {};
const event = (name: string) => ({ addListener: (fn: Listener) => (listeners[name] ??= []).push(fn), removeListener() {}, hasListener: () => false });
const fire = (name: string, ...args: unknown[]) => (listeners[name] ?? []).map((fn) => fn(...args));

const fake = {
  tabs: new Map(),
  noPage: new Set(), // tabs Safari unloaded: a script there fails
  // Each extension call takes this long of Safari's main thread, one after
  // another (a busy Mac just after a relaunch).
  callMs: 0,
  calls: [] as { what: string, tabId: number | null, name: string | null, at: number }[],
  local: {} as Record<string, any>, // stored JSON
  session: {} as Record<string, any>,
  updates: [] as { id: number, change: object, at: number }[],
};
let turn: Promise<unknown> = Promise.resolve();
const safari = <T>(what: string, tabId: number | null, name: string | null, fn: () => T | Promise<T>): Promise<T> => {
  const call = turn.then(() => (fake.callMs ? elapse(fake.callMs, 'the fake Safari call\'s latency') : null)).then(() => {
    fake.calls.push({ what, tabId, name, at: Date.now() });
    return fn();
  });
  turn = call.catch(() => {});
  return call;
};
const pick = (store: Record<string, any>, keys?: string | string[] | Record<string, unknown> | null) => {
  if (keys == null) return structuredClone(store);
  const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
  return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
};
const bringToFront = (id: number) => {
  const tab = fake.tabs.get(id);
  if (!tab || tab.active) return;
  for (const t of fake.tabs.values()) if (t.windowId === tab.windowId) t.active = t.id === id;
  fire('onActivated', { tabId: id, windowId: tab.windowId });
};
globalThis.chrome = fakeBrowser({
  runtime: {
    id: 'test',
    getURL: (p) => `safari-web-extension://test/${p}`,
    getManifest: () => ({ version: '0', content_scripts: [{ js: ['content.js'] }] }),
    onInstalled: event('onInstalled'), onStartup: event('onStartup'), onMessage: event('onMessage'),
    sendMessage: async () => undefined,
    sendNativeMessage: async () => undefined,
  },
  permissions: { contains: () => safari('contains', null, null, () => true), onAdded: event('pAdded'), onRemoved: event('pRemoved') },
  alarms: { get: async () => undefined, create: async () => {}, onAlarm: event('onAlarm') },
  commands: { onCommand: event('onCommand') },
  windows: {
    // Windows as far as Margin reads them here; its updates' answers unread.
    get: async (id) => ({ id, focused: true }), getAll: async () => [{ id: 1, focused: true }], getLastFocused: async () => ({ id: 1 }),
    update: async () => {}, onFocusChanged: event('onFocusChanged'), onRemoved: event('wRemoved'), onBoundsChanged: event('wBounds'),
  },
  tabs: {
    get: (id) => safari('get', id, null, () => { const t = fake.tabs.get(id); if (!t) throw new Error(`No tab with id ${id}`); return { ...t }; }),
    query: (filter = {}) => safari(Object.keys(filter).length ? 'query' : 'query all', null, null, () => [...fake.tabs.values()].filter((t) => (filter.active == null || t.active === filter.active) && (filter.windowId == null || t.windowId === filter.windowId)).map((t) => ({ ...t }))),
    update: (id, change) => safari('update', id, null, () => {
      fake.updates.push({ id, change, at: Date.now() });
      if (change.active) bringToFront(id);
      return { ...fake.tabs.get(id) };
    }),
    sendMessage: (tabId, message) => (fake.noPage.has(tabId) ? Promise.reject(new Error('no page')) : elapse(2, 'the fake sendMessage\'s latency').then(() => (message?.type === 'switching' || message?.type === 'margin-release' ? true : message?.type === 'margin-hold' ? new Promise(() => {}) : undefined))),
    getZoom: async () => 1, getZoomSettings: async () => ({ defaultZoomFactor: 1 }),
    create: async () => { throw new Error('not here'); }, remove: async () => {}, reload: async () => {},
    onActivated: event('onActivated'), onCreated: event('onCreated'), onUpdated: event('onUpdated'), onRemoved: event('onRemoved'),
    onMoved: event('onMoved'), onAttached: event('onAttached'), onDetached: event('onDetached'), onZoomChange: event('onZoomChange'),
  },
  scripting: {
    executeScript: ({ target, func, files, args }) => safari('script', target.tabId, files ? 'files' : func?.name ?? 'anonymous', () => {
      if (fake.noPage.has(target.tabId)) throw new Error('Could not execute script on this tab');
      let result: unknown = true;
      if (func?.name === 'prepareSidebarInPage') result = { ready: true, token: args?.[0]?.token };
      else if (func?.name === 'paintBarrierInPage') result = 'drawn';
      else if (func?.name === 'cutOffInPage') result = { cutOff: false };
      return [{ result }];
    }),
    getRegisteredContentScripts: async () => [], registerContentScripts: async () => {}, unregisterContentScripts: async () => {}, updateContentScripts: async () => {},
  },
  storage: {
    local: {
      get: async (keys) => pick(fake.local, keys),
      set: async (items) => { Object.assign(fake.local, structuredClone(items)); },
      remove: async (keys) => { for (const k of ([] as string[]).concat(keys)) delete fake.local[k]; },
    },
    session: {
      get: async (keys) => pick(fake.session, keys),
      set: async (items) => { Object.assign(fake.session, structuredClone(items)); },
      remove: async () => {},
    },
    onChanged: event('sChanged'),
  },
});

// Tab 1 in front and tab 2 loaded; tabs 3–42 unloaded (Safari restores only
// the tab in front of a window at a relaunch).
const UNLOADED = Array.from({ length: 40 }, (_, i) => i + 3);
for (let id = 1; id <= 42; id++) fake.tabs.set(id, { id, windowId: 1, url: `https://t${id}.test/`, title: `T${id}`, index: id - 1, status: 'complete', active: id === 1 });
for (const id of UNLOADED) fake.noPage.add(id);
// Busy from the start: the background starts and starts the repair (a fresh session).
fake.callMs = 15;

const { appLink } = await import('../extension/background/app-link.ts');
const realStart = appLink.start;
let draw!: Parameters<typeof appLink.onDrawn>[0];
const listen = appLink.onDrawn;
appLink.onDrawn = (cb) => { draw = cb; return listen(cb); };
let release!: () => void;
const connecting = new Promise<void>((resolve) => { release = resolve; });
let linking = false;
appLink.start = async () => { linking = true; await connecting; };
await import('../extension/background.ts');
appLink.onDrawn = listen;
const store = await import('../extension/background/store.ts');
const { injectIntoOpenTabs, tabShown } = await import('../extension/background/tabs.ts');

const scripts = (id: number, name: string | null = null) => fake.calls.filter((c) => c.what === 'script' && c.tabId === id && (name == null || c.name === name));

test('a fresh launch and a concurrent update give the first link priority over the open-tab repair', async () => {
  await untilOr(() => linking, { timeout: 1000, interval: 10 });
  const updating = fire('onInstalled', { reason: 'update' });
  try {
    await elapse(45, 'three serial browser calls while the first link is still busy');
    assert.ok(linking);
    assert.ok(!fake.calls.some((c) => c.what === 'query all' || c.what === 'script'));
  } finally {
    appLink.start = realStart;
    release();
  }
  await untilOr(() => fake.calls.some((c) => c.what === 'script'), { timeout: 1000, interval: 10 });
  assert.ok(fake.calls.some((c) => c.what === 'script'));
  await Promise.all(updating);
});

test('the repair asks each unloaded tab once (not twice per pass, over four passes), and no pass after the first asks them again', async () => {
  fake.callMs = 0;
  for (const id of UNLOADED) assert.equal(scripts(id).length, 1, `tab ${id}: ${scripts(id).map((c) => c.name).join(', ')}`);
  const contains = fake.calls.filter((c) => c.what === 'contains').length;
  assert.ok(contains <= fake.tabs.size + 2, `site access asked about once per site, not per question (${contains})`);
  // Another repair (Margin updated meanwhile): still nothing for them.
  const before = fake.calls.length;
  await injectIntoOpenTabs({ retry: false });
  assert.deepEqual(fake.calls.slice(before).filter((c) => c.what === 'script'), []);
});

test('a tab found with no page is asked again once a tab event says its page changed, or once it\'s shown', async () => {
  const tab = { ...fake.tabs.get(3), status: 'loading' };
  await Promise.all(fire('onUpdated', 3, { status: 'loading' }, tab));
  tabShown(4); // its activation (background.ts)
  const before = fake.calls.length;
  await injectIntoOpenTabs({ retry: false });
  const asked = new Set(fake.calls.slice(before).filter((c) => c.what === 'script').map((c) => c.tabId!)); // (a script's call: its tab's)
  assert.deepEqual([...asked].sort((a, b) => a - b), [3, 4]);
});

// (From quiet-switches.test.ts, gone with the copy's own tracking of its tabs.)
test('a run of quick switches: the page check (its copy of Margin, tabs.ts ensureCurrent) is the last tab\'s only, once the window has settled', async () => {
  await untilOr(() => store.isSynced(), { timeout: 1000, interval: 10 });
  const from = Date.now();
  // Eight activations 40 ms apart (a held key's shows), each a tab never checked yet.
  for (let id = 10; id <= 17; id++) {
    bringToFront(id);
    await elapse(40, 'a held key\'s shows, 40 ms apart');
  }
  await elapse(500, 'unexamined: was a fixed wait');
  // (Of the eight: the repair's own later passes may ask others meanwhile.)
  const checked = new Set(fake.calls.filter((c) => c.at >= from && c.what === 'script' && c.tabId! >= 10 && c.tabId! <= 17).map((c) => c.tabId));
  assert.deepEqual([...checked], [17], 'the tab in front once the window settled, none of those passed');
});

test('linked Safari leaves restored pages alone and repairs the confirmed window when shown', async () => {
  const saved = { linked: appLink.linked, drawn: appLink.drawn, drawsWindow: appLink.drawsWindow, view: appLink.view };
  const windows: Record<number, boolean> = {};
  appLink.linked = () => true;
  appLink.drawn = (id) => id == null ? undefined : windows[id];
  appLink.drawsWindow = (id) => id == null || windows[id] !== false;
  appLink.view = () => ({ epoch: 'test', drawn: { ...windows } });
  fake.tabs.set(80, { ...fake.tabs.get(1), id: 80, active: true, windowId: 8 });
  fake.tabs.set(90, { ...fake.tabs.get(1), id: 90, active: true, windowId: 9 });
  try {
    const from = fake.calls.length;
    const update = Promise.all(fire('onInstalled', { reason: 'update' }));
    await elapse(25, 'the app answers shortly after the snapshot');
    windows[8] = false;
    draw(8, false, undefined);
    await update;
    await Promise.all(fire('onFocusChanged', 8));
    await Promise.all(fire('onActivated', { windowId: 8, tabId: 80 }));
    await elapse(380, 'let the settled activation check run');
    assert.deepEqual(fake.calls.slice(from).filter((c) => ['query', 'query all', 'script'].includes(c.what)), []);
    windows[9] = true;
    draw(9, true, undefined);
    assert.ok(await untilOr(() => scripts(90).length > 0, { timeout: 1500, interval: 10 }));
    await injectIntoOpenTabs({ retry: false, includeWindow: (id) => windows[id] === true });
    assert.equal(scripts(80).length, 0);
    const since = fake.calls.length;
    windows[9] = false;
    draw(9, false, true);
    await turn;
    assert.ok(fake.calls.slice(since).some((c) => c.what === 'query'), 'a real release still tells the front tab');
  } finally {
    Object.assign(appLink, saved);
    fake.tabs.delete(80);
    fake.tabs.delete(90);
  }
});

test.after(() => setTimeout(() => process.exit(0), 50));
