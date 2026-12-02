// Nothing outside Margin's windows (DECISIONS.md, 2026-12-01): in a window Margin.app draws nothing over (the person's
// own: the Mac's Margin.app says `drawn` false of every window it doesn't host), and in a copy not linked to the app,
// the extension does nothing: no archive or sleep pass closes a tab there, no command or page press navigates (Safari's
// ⌥⌘ arrows are its own tab keys), no tab moves. A copy whose windows the app hosts (`hosts`: its hostShow) runs
// neither pass at all: Margin.app and margin-core own its items. Where the app draws and doesn't host (Windows'
// overlay shell, which says nothing of `drawn`), both passes act as before. The background's side, against a fake of
// Safari's API, with the link's word played on the background's own link object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser } from './fake-browser.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Listener = (...args: any[]) => unknown;
const listeners: Record<string, Listener[]> = {};
const event = (name: string) => ({ addListener: (fn: Listener) => (listeners[name] ??= []).push(fn), removeListener() {}, hasListener: () => false });
const fire = (name: string, ...args: unknown[]) => Promise.all((listeners[name] ?? []).map((fn) => fn(...args)));

const HOUR = 3600_000;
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
fake.session.startWorkAt = Date.now(); // (the start's archive pass done already)

await import('../extension/background.ts');
const store = await import('../extension/background/store.ts');
const M = await import('../extension/state/model.ts');
const { appLink } = await import('../extension/background/app-link.ts');
const { sleepIdle, setSleepTiming } = await import('../extension/background/sleep.ts');
const { handlers } = await import('../extension/background/handlers.ts');
setSleepTiming({ gapMs: 1, askMs: 150 });
for (let i = 0; i < 100 && !store.isSynced(); i++) await sleep(10);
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

// Window 1: tab 10 in front, 11 and 12 behind; window 2: tab 20 in front, 21 and 22 behind. Every tab behind unused
// for 30 hours (past the archive's 12 and sleep's 4).
async function setUp() {
  fake.tabs.clear();
  for (const [id, windowId, active] of [[10, 1, true], [11, 1, false], [12, 1, false], [20, 2, true], [21, 2, false], [22, 2, false]] as const) {
    fake.tabs.set(id, { id, windowId, url: `https://t${id}.test/`, title: `T${id}`, index: id % 10, active, status: 'complete' });
  }
  await store.mutate((s) => {
    let next = { ...s, tabs: {}, tabSpace: {}, keptTabs: {}, archive: [], settings: { ...s.settings, archiveAfterHours: 12, sleepAfterHours: 4, neverSleepSites: [] } } as typeof s;
    for (const t of fake.tabs.values()) {
      next = M.upsertTab(next, t, Date.now());
      next = { ...next, tabs: { ...next.tabs, [t.id]: { ...next.tabs[t.id], active: t.active, lastActive: Date.now() - (t.active ? 0 : 30 * HOUR) } } };
    }
    return next;
  });
  Object.assign(fake, { removed: [], updates: [], moves: [], asked: [] });
}
const archived = async () => (await store.load()).archive.map((a) => a.url).sort();
const archiveNow = () => (globalThis.margin.archiveNow as () => Promise<number>)();

test('not linked to Margin.app: no archive pass, no sleep pass; every tab stays open', async () => {
  linkSays({ linked: false });
  await setUp();
  assert.equal(await archiveNow(), 0);
  assert.deepEqual(await archived(), []);
  const pass = await sleepIdle();
  assert.deepEqual(pass, { due: 0, slept: 0, skipped: {}, stopped: null });
  assert.deepEqual([fake.removed, fake.asked], [[], []], 'nothing closed, no page asked');
});

test('linked, in the person\'s own window (drawn false): its tabs are neither archived nor put to sleep; a window the app said it draws, not hosting, is Margin\'s; one it said nothing of (the overlay shell\'s, gone) isn\'t', async () => {
  linkSays({ drawn: { 1: false, 3: true } });
  await setUp();
  assert.equal(await archiveNow(), 0, 'window 2 never said: not Margin\'s');
  assert.deepEqual(await sleepIdle(), { due: 0, slept: 0, skipped: {}, stopped: null });
  linkSays({ drawn: { 1: false, 2: true } });
  await setUp();
  assert.equal(await archiveNow(), 2);
  assert.deepEqual(await archived(), ['https://t21.test/', 'https://t22.test/'], 'window 2\'s only');
  assert.deepEqual(fake.removed.sort(), [21, 22]);
  await setUp();
  const pass = await sleepIdle();
  assert.deepEqual(pass, { due: 2, slept: 2, skipped: {}, stopped: null });
  assert.deepEqual(fake.asked.sort(), [21, 22], 'window 1\'s pages never asked');
  assert.deepEqual(fake.removed.sort(), [21, 22]);
});

test('linked, not hosted, every window the person\'s own (Mac Chrome\'s and Edge\'s copies): the archive pass touches nothing, a kept tab that isn\'t open neither', async () => {
  linkSays({ drawn: { 1: false, 2: false } });
  await setUp();
  const old = Date.now() - 30 * HOUR;
  await store.mutate((s) => ({ ...s, keptTabs: { ...s.keptTabs, 't-kept1': { id: 't-kept1', url: 'https://kept.test/', title: 'Kept', favIconUrl: '', spaceId: Object.keys(s.spaces ?? {})[0] ?? 'work', order: 0.1, lastActive: old, keptAt: old, why: 'window' } } } as typeof s));
  assert.equal(await archiveNow(), 0);
  assert.deepEqual(await archived(), []);
  assert.ok((await store.load()).keptTabs['t-kept1'], 'still kept');
  assert.deepEqual([fake.removed, fake.asked], [[], []]);
  const pass = await sleepIdle();
  assert.deepEqual(pass, { due: 0, slept: 0, skipped: {}, stopped: null });
});

test('a copy Margin.app hosts (its hostShow heard): no archive or sleep pass at all, its hosted window\'s tabs and the rest; the app\'s cap still asks whether an item\'s page may go (hostMayClose)', async () => {
  linkSays({ drawn: { 1: false, 2: true }, hosts: true });
  await setUp();
  assert.equal(await archiveNow(), 0);
  assert.deepEqual(await archived(), []);
  const pass = await sleepIdle();
  assert.deepEqual(pass, { due: 0, slept: 0, skipped: {}, stopped: null });
  assert.deepEqual([fake.removed, fake.asked], [[], []]);
  // The app's item window cap (margin-core): sleep's own checks, asked of the item's tab, as before.
  await handlers.hostShow({ windowId: 2, itemId: 't-item', url: 'https://t21.test/' }, { app: true, tab: { windowId: 2 } } as unknown as BrowserMessageSender);
  const may = await handlers.hostMayClose({ itemId: 't-item' }, { app: true, tab: { windowId: 2 } } as unknown as BrowserMessageSender);
  assert.deepEqual(may, { ok: true });
  assert.deepEqual(fake.asked, [21], 'its page asked (anyVisibility)');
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
    const reply = await new Promise((resolve) => { listeners.onMessage[0]({ type: 'navigate', action: 'next-tab' }, { tab: { ...fake.tabs.get(10) }, url: 'https://t10.test/' }, resolve); });
    assert.deepEqual(reply, { ok: true, result: false }, `${what}: the page's press not taken`);
    await sleep(60);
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
    await sleep(60);
    assert.deepEqual(pushed.filter(([, m]) => m.type === 'appCommand'), ['next-tab', 'prev-tab', 'next-space', 'prev-space'].map((name) => [1, { type: 'appCommand', name }]));
    assert.deepEqual([fake.updates, fake.moves], [[], []], 'nothing switched by the copy');
    // A window the app said nothing of (the overlay shell's, gone), and one it doesn't host: nothing told, nothing switched.
    pushed.length = 0;
    linkSays({ drawn: {} });
    await fire('onCommand', 'next-tab', { id: 20, windowId: 2 });
    await sleep(60);
    assert.deepEqual([pushed, fake.updates], [[], []]);
  } finally {
    appLink.push = push;
  }
});
