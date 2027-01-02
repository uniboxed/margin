// Nothing outside Margin's windows (DECISIONS.md, 2026-12-01): in a window Margin.app draws nothing over (the person's
// own: the Mac's Margin.app says `drawn` false of every window it doesn't host), and in a copy not linked to the app,
// the extension does nothing: no command or page press navigates (Safari's ⌥⌘ arrows are its own tab keys), no tab
// moves. The copy's own archive and sleep passes went with its own spaces (the TS copy's retirement, step f): Margin.app
// and margin-core own a hosted copy's items (the item windows' cap still asks the copy, `hostMayClose`). The
// background's side, against a fake of Safari's API, with the link's word played on the background's own link object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser } from './fake-browser.ts';
import { elapse, untilOr } from './support/wait.ts';

type Listener = (...args: any[]) => unknown;
const listeners: Record<string, Listener[]> = {};
const event = (name: string) => ({ addListener: (fn: Listener) => (listeners[name] ??= []).push(fn), removeListener() {}, hasListener: () => false });
const fire = (name: string, ...args: unknown[]) => Promise.all((listeners[name] ?? []).map((fn) => fn(...args)));

// local, session: stored JSON. updates: tabs.update calls (a switch, a navigation). removed: tabs closed.
const fake = { tabs: new Map(), local: {} as Record<string, any>, session: {} as Record<string, any>, removed: [] as number[], updates: [] as { id: number, props: Record<string, unknown> }[], moves: [] as number[], asked: [] as number[] };
const pick = (store: Record<string, any>, keys?: string | string[] | Record<string, unknown> | null) => {
  if (keys == null) return structuredClone(store);
  const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
  return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
};
globalThis.fetch = (async () => ({ ok: true, text: async () => '{}', json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) })) as unknown as typeof fetch;
globalThis.chrome = fakeBrowser({
  runtime: {
    id: 'test',
    getURL: (p) => `safari-web-extension://test/${p}`,
    getManifest: () => ({ version: '0', content_scripts: [{ js: ['content.js'] }] }),
    onInstalled: event('onInstalled'), onStartup: event('onStartup'), onMessage: event('onMessage'),
    sendMessage: async () => undefined,
    sendNativeMessage: async () => undefined,
  },
  permissions: { contains: async () => true, onAdded: event('pAdded'), onRemoved: event('pRemoved') },
  alarms: { get: async () => ({}) as { name: string, scheduledTime: number }, create: async () => {}, onAlarm: event('onAlarm') },
  commands: { onCommand: event('onCommand') },
  windows: {
    get: async (id) => ({ id, focused: id === 1 }), getAll: async () => [{ id: 1, focused: true }, { id: 2, focused: false }], getLastFocused: async () => ({ id: 1 }),
    update: async () => {}, create: async () => ({}), onFocusChanged: event('onFocusChanged'), onRemoved: event('wRemoved'), onBoundsChanged: event('wBounds'),
  },
  tabs: {
    get: async (id) => { const t = fake.tabs.get(id); if (!t) throw new Error(`No tab with id: ${id}`); return { ...t }; },
    query: async (filter = {}) => [...fake.tabs.values()].filter((t) => (filter.active == null || t.active === filter.active) && (filter.windowId == null || t.windowId === filter.windowId)).map((t) => ({ ...t })),
    update: async (id, props) => {
      fake.updates.push({ id, props: { ...props } });
      const t = fake.tabs.get(id);
      if (t && props?.active) for (const o of fake.tabs.values()) if (o.windowId === t.windowId) o.active = o.id === id;
      return { ...t };
    },
    move: async (id) => { fake.moves.push(id as number); return { ...fake.tabs.get(id) }; },
    create: async () => ({}),
    remove: async (ids) => { for (const id of ([] as number[]).concat(ids)) { fake.removed.push(id); fake.tabs.delete(id); } },
    sendMessage: async () => undefined,
    getZoom: async () => 1, getZoomSettings: async () => ({ defaultZoomFactor: 1 }), reload: async () => {},
    onActivated: event('onActivated'), onCreated: event('onCreated'), onUpdated: event('onUpdated'), onRemoved: event('onRemoved'),
    onMoved: event('onMoved'), onAttached: event('onAttached'), onDetached: event('onDetached'), onZoomChange: event('onZoomChange'),
  },
  webNavigation: { onCommitted: event('navCommitted') },
  scripting: {
    // A sleep pass's question (background/sleep.ts sleepInPage): every page may sleep. Anything else: a page there.
    executeScript: async ({ target, func }) => {
      if (func?.name !== 'sleepInPage') return [{ result: true }];
      fake.asked.push(target.tabId);
      return [{ frameId: 0, result: { ok: true, top: true, judged: 'margin', foreign: 0 } }];
    },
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

fake.session.alive = true;
fake.session.since = 1;
fake.session.startWorkAt = Date.now(); // (the start's work done already)

await import('../extension/background.ts');
const store = await import('../extension/background/store.ts');
const { appLink } = await import('../extension/background/app-link.ts');
const { setSleepTiming } = await import('../extension/background/sleep.ts');
const { handlers } = await import('../extension/background/handlers.ts');
const { fromStorage, pageKeys, withChanges } = await import('../extension/shared/stored.ts');
setSleepTiming({ askMs: 150 });
await untilOr(() => store.isSynced(), { timeout: 1000, interval: 10 });
assert.ok(store.isSynced(), 'synced');

// The link's word, as the background's link object would have it (background/link.ts drawn, drawsWindow, hosts).
// `linked: false`: no app; `drawn`: what it said of each window; `hosts`: it hosts this copy's windows.
function linkSays({ linked = true, drawn = {}, hosts = false }: { linked?: boolean, drawn?: Record<number, boolean>, hosts?: boolean } = {}) {
  appLink.drawn = (w) => (linked ? drawn[w as number] : undefined);
  appLink.drawsWindow = (w) => linked && (w == null || drawn[w as number] !== false);
  appLink.hosts = () => linked && hosts;
  appLink.linked = () => linked;
  appLink.pageState = () => (linked ? 'linked' : 'off');
  appLink.push = () => linked;
}

// Window 1: tab 10 in front, 11 and 12 behind; window 2: tab 20 in front, 21 and 22 behind.
async function setUp() {
  fake.tabs.clear();
  for (const [id, windowId, active] of [[10, 1, true], [11, 1, false], [12, 1, false], [20, 2, true], [21, 2, false], [22, 2, false]] as const) {
    fake.tabs.set(id, { id, windowId, url: `https://t${id}.test/`, title: `T${id}`, index: id % 10, active, status: 'complete' });
  }
  await store.mutate((s) => ({ ...s, settings: { ...s.settings, neverSleepSites: [] } }));
  Object.assign(fake, { removed: [], updates: [], moves: [], asked: [] });
}

test('a copy Margin.app hosts (its hostShow heard): the app\'s cap asks whether an item\'s page may go (hostMayClose), sleep\'s own checks; nothing closed by the copy', async () => {
  linkSays({ drawn: { 1: false, 2: true }, hosts: true });
  await setUp();
  // The app's item window cap (margin-core): sleep's own checks, asked of the item's tab, as before.
  await handlers.hostShow({ windowId: 2, itemId: 't-item', url: 'https://t21.test/' }, { app: true, tab: { windowId: 2 } } as unknown as BrowserMessageSender);
  const may = await handlers.hostMayClose({ itemId: 't-item' }, { app: true, tab: { windowId: 2 } } as unknown as BrowserMessageSender);
  assert.deepEqual(may, { ok: true });
  assert.deepEqual(fake.asked, [21], 'its page asked (anyVisibility)');
  assert.deepEqual(fake.removed, [], 'nothing closed by the copy');
});

test('Margin.app\'s import asks for this copy\'s set: its stored spaces, read only; never a page\'s request', async () => {
  await setUp();
  const before = JSON.stringify(await store.load());
  const set = await handlers.importSet({}, { app: true } as unknown as BrowserMessageSender) as { values: Record<string, Record<string, unknown>> };
  assert.deepEqual(Object.keys(set.values), ['spaces', 'pins', 'folders', 'tabs', 'archive']);
  assert.ok(Object.keys(set.values.spaces).length >= 1);
  assert.equal(JSON.stringify(await store.load()), before, 'nothing written');
  await assert.rejects(handlers.importSet({}, { tab: { id: 10, windowId: 1 } } as unknown as BrowserMessageSender), /the app's request only/);
});

test('Margin\'s page-feature settings told by the app: kept where the pages read them, only those; never a page\'s request', async () => {
  await setUp();
  await handlers.pageSettings({ blockGestures: true, swipeNavigation: false, neverSleepSites: ['a.example'], theme: 'noir' }, { app: true } as unknown as BrowserMessageSender);
  const settings = (await store.load()).settings as unknown as Record<string, unknown>;
  assert.equal(settings.blockGestures, true);
  assert.equal(settings.swipeNavigation, false);
  assert.deepEqual(settings.neverSleepSites, ['a.example']);
  assert.notEqual(settings.theme, 'noir', 'anything else left out');
  await assert.rejects(handlers.pageSettings({ blockGestures: false }, { tab: { id: 10, windowId: 1 } } as unknown as BrowserMessageSender), /the app's request only/);
});

test('a page\'s word of what turns it (a mouse\'s wheel or a trackpad) is kept for every page, apart from the state; a page\'s only, in the copy that owns the state', async () => {
  await setUp();
  const from = { tab: { id: 10, windowId: 1 } } as unknown as BrowserMessageSender;
  const before = JSON.stringify(await store.load());
  await handlers.mouseWheel({ on: true }, from);
  assert.equal(fake.local.mouseWheel, true);
  await handlers.mouseWheel({ on: false }, { app: true } as unknown as BrowserMessageSender);
  await handlers.mouseWheel({ on: 'no' } as unknown as { on: boolean }, from);
  assert.equal(fake.local.mouseWheel, true, 'not the app\'s, nor anything but a yes or a no');
  await handlers.mouseWheel({ on: false }, from);
  assert.equal(fake.local.mouseWheel, false);
  assert.equal(JSON.stringify(await store.load()), before, 'the state as it was');
  assert.ok(pageKeys().includes('mouseWheel'), 'read by pages with theirs');
  assert.equal(withChanges(fromStorage({ openTabs: { tabs: {} } }), { mouseWheel: { newValue: true } }).mouseWheel, true, 'and taken as it changes');
});

test('a hosted request says the app hosts this copy\'s windows (background/link.ts hosting)', async () => {
  linkSays({ drawn: { 2: true } });
  let said = 0;
  const hosting = appLink.hosting;
  appLink.hosting = () => { said++; };
  try {
    await setUp();
    await handlers.hostShow({ windowId: 2, itemId: 't-other', url: 'https://t22.test/' }, { app: true, tab: { windowId: 2 } } as unknown as BrowserMessageSender);
    assert.equal(said, 1);
  } finally {
    appLink.hosting = hosting;
  }
});

test('in the person\'s own window, and with no app linked: the navigation commands and a page\'s press do nothing (no tab switched, none moved); ⌘T\'s command only tells the set-up window', async () => {
  for (const [what, says] of [['the person\'s own window', { drawn: { 1: false } }], ['no app linked', { linked: false }]] as const) {
    linkSays(says);
    await setUp();
    for (const command of ['next-tab', 'prev-tab', 'next-space', 'prev-space', 'new-tab', 'open-palette', 'toggle-sidebar']) {
      await fire('onCommand', command, { id: 10, windowId: 1 });
    }
    const handled = listeners.onMessage[0]({ type: 'navigate', action: 'next-tab' }, { tab: { ...fake.tabs.get(10) }, url: 'https://t10.test/' }, () => {});
    assert.equal(handled, false, `${what}: a page's press is no request of the copy's (its pages take no keys)`);
    await elapse(60, 'a negative check: nothing happens within it');
    assert.deepEqual([fake.updates, fake.moves, fake.removed], [[], [], []], `${what}: nothing switched, moved or closed`);
    assert.equal(fake.tabs.get(10).active, true, `${what}: the tab in front stays`);
  }
});

test('a navigation command the person assigned, in a window Margin.app hosts: told to the app (`appCommand`), as Margin\'s own key; the copy\'s own tabs never switched; elsewhere nothing', async () => {
  linkSays({ drawn: { 1: true }, hosts: true });
  await setUp();
  const pushed: [number, Record<string, unknown>][] = [];
  const push = appLink.push;
  appLink.push = ((w: number, m: Record<string, unknown>) => { pushed.push([w, m]); return true; }) as typeof appLink.push;
  try {
    await handlers.hostShow({ windowId: 1, itemId: 't-item', url: 'https://t10.test/' }, { app: true, tab: { windowId: 1 } } as unknown as BrowserMessageSender);
    Object.assign(fake, { updates: [], moves: [] });
    for (const command of ['next-tab', 'prev-tab', 'next-space', 'prev-space']) await fire('onCommand', command, { id: 10, windowId: 1 });
    await elapse(60, 'unexamined: was a fixed wait');
    assert.deepEqual(pushed.filter(([, m]) => m.type === 'appCommand'), ['next-tab', 'prev-tab', 'next-space', 'prev-space'].map((name) => [1, { type: 'appCommand', name }]));
    assert.deepEqual([fake.updates, fake.moves], [[], []], 'nothing switched by the copy');
    // A window the app said nothing of (the overlay shell's, gone), and one it doesn't host: nothing told, nothing switched.
    pushed.length = 0;
    linkSays({ drawn: {} });
    await fire('onCommand', 'next-tab', { id: 20, windowId: 2 });
    await elapse(60, 'a negative check: nothing happens within it');
    assert.deepEqual([pushed, fake.updates], [[], []]);
  } finally {
    appLink.push = push;
  }
});

test('in Safari the app opens the YouTube homepage directly for a new tab, an existing tab and a new window', async (t) => {
  await setUp();
  linkSays({ drawn: { 2: true }, hosts: true });
  const app = { app: true } as BrowserMessageSender;
  const home = 'https://www.youtube.com/';
  const request = { windowId: 2, itemId: 't-home', url: 'https://youtube.com' };
  const created = t.mock.method(chrome.tabs, 'create', async (props: { windowId: number, url: string }) => {
    const tab = { ...props, id: 23 };
    fake.tabs.set(tab.id, tab);
    return tab;
  });
  const shown = await handlers.hostShow(request, app);
  assert.equal(fake.tabs.get(shown.tabId).url, home);
  assert.equal(request.url, 'https://youtube.com', 'the original request stays intact');
  for (const url of ['https://YouTube.com/', 'http://youtube.com']) {
    await handlers.hostNavigate({ itemId: request.itemId, url }, app);
    assert.deepEqual(fake.updates.at(-1), { id: shown.tabId, props: { url: home, active: true } });
  }

  for (const url of [home, 'https://youtube.com/?a=b', 'https://youtube.com/#part', 'https://youtube.com/watch?v=a%2Bb',
    'https://youtu.be/a', 'https://music.youtube.com/', 'https://youtube.com//', 'https://youtube.com./',
    'https://youtube.com.example.org', 'https://youtube.com@other.test/', 'https://youtube.com:8443/',
    'https://other.test/?url=https://youtube.com', 'https://other.test/download', 'about:blank']) {
    await handlers.hostNavigate({ itemId: request.itemId, url }, app);
    assert.equal(fake.updates.at(-1)?.props.url, url);
  }

  // The window opened at the destination can still have a blank address on its first show.
  const opened = t.mock.method(chrome.windows, 'create', async () => {
    fake.tabs.set(30, { id: 30, windowId: 3, active: true, url: '' });
    return { id: 3 };
  });
  await handlers.newWindow({ url: request.url, hosted: true }, app);
  assert.equal(opened.mock.calls[0].arguments[0]?.url, home);
  const first = await handlers.hostShow({ ...request, windowId: 3, itemId: 't-first' }, app);
  assert.equal(first.tabId, 30);
  assert.equal(created.mock.callCount(), 1, 'the first show reuses the window’s loading tab');
});
