// Margin's tabs through the background's own listeners (background.ts), against
// a fake of Safari's API: what a browser tab's close does to its Margin tab
// (to the archive when closed on its own, kept when its window closes or
// Margin puts it to sleep), opening a tab that isn't open where it's clicked,
// closing, pinning and archiving one, and the queue of changes for Margin.app.
// The rules themselves (state/model.ts) are in tests/margin-tabs.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser } from './fake-browser.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// A listener, called with whatever its event gives.
type Listener = (...args: any[]) => unknown;
const listeners: Record<string, Listener[]> = {};
const event = (name: string) => ({ addListener: (fn: Listener) => (listeners[name] ??= []).push(fn), removeListener() {}, hasListener: () => false });
const fire = (name: string, ...args: unknown[]) => Promise.all((listeners[name] ?? []).map((fn) => fn(...args)));

const fake = {
  tabs: new Map(),
  nextId: 500,
  created: [] as { windowId: number, url?: string, index?: number, active: boolean }[],
  removed: [] as number[],
  local: {} as Record<string, any>, // stored JSON
  session: {} as Record<string, any>,
  // What a page answers the sleep pass (background/sleep.ts sleepInPage).
  page: (() => ({ ok: true, judged: 'margin' })) as (tabId: number) => { ok: boolean, why?: string, judged?: string },
};
const pick = (store: Record<string, any>, keys?: string | string[] | Record<string, unknown> | null) => {
  if (keys == null) return structuredClone(store);
  const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
  return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
};
const reindex = (windowId?: number) => [...fake.tabs.values()].filter((t) => t.windowId === windowId).sort((a, b) => a.index - b.index).forEach((t, i) => { t.index = i; });
// Safari closing a tab (its tab bar, ⌘W, or its window closing).
async function closeInSafari(id: number, isWindowClosing = false) {
  const tab = fake.tabs.get(id);
  fake.tabs.delete(id);
  reindex(tab.windowId);
  await fire('onRemoved', id, { windowId: tab.windowId, isWindowClosing });
}
// Only what Margin reads of a response.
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
  // An alarm there already (its fields unread: background.ts).
  alarms: { get: async () => ({}) as { name: string, scheduledTime: number }, create: async () => {}, onAlarm: event('onAlarm') },
  commands: { onCommand: event('onCommand') },
  windows: {
    // Windows as far as Margin reads them here; its updates' answers unread.
    get: async (id) => ({ id, focused: true }), getAll: async () => [{ id: 1, focused: true }], getLastFocused: async () => ({ id: 1 }),
    update: async () => {}, create: async () => ({}), onFocusChanged: event('onFocusChanged'), onRemoved: event('wRemoved'), onBoundsChanged: event('wBounds'),
  },
  tabs: {
    get: async (id) => { const t = fake.tabs.get(id); if (!t) throw new Error(`No tab with id: ${id}`); return { ...t }; },
    query: async (filter = {}) => [...fake.tabs.values()].filter((t) => (filter.active == null || t.active === filter.active) && (filter.windowId == null || t.windowId === filter.windowId)).map((t) => ({ ...t })),
    update: async (id, change) => {
      const tab = fake.tabs.get(id);
      if (!tab) throw new Error(`No tab with id: ${id}`);
      if (change.active) for (const t of fake.tabs.values()) if (t.windowId === tab.windowId) t.active = t.id === id;
      return { ...tab };
    },
    create: async ({ windowId, url, active, index }) => {
      const win = windowId ?? 1;
      const count = [...fake.tabs.values()].filter((t) => t.windowId === win).length;
      const at = Number.isInteger(index) ? Math.min(index!, count) : count; // (a number: just checked)
      for (const t of fake.tabs.values()) if (t.windowId === win && t.index >= at) t.index++;
      if (active) for (const t of fake.tabs.values()) if (t.windowId === win) t.active = false;
      const tab = { id: fake.nextId++, windowId: win, url, title: '', index: at, active: !!active, status: 'loading' };
      fake.tabs.set(tab.id, tab);
      fake.created.push({ windowId: win, url, index, active: !!active });
      void fire('onCreated', { ...tab });
      return { ...tab };
    },
    remove: async (ids) => {
      for (const id of ([] as number[]).concat(ids)) {
        if (!fake.tabs.has(id)) throw new Error(`No tab with id: ${id}`);
        fake.removed.push(id);
        await closeInSafari(id, false);
      }
    },
    sendMessage: async () => undefined,
    getZoom: async () => 1, getZoomSettings: async () => ({ defaultZoomFactor: 1 }), reload: async () => {},
    onActivated: event('onActivated'), onCreated: event('onCreated'), onUpdated: event('onUpdated'), onRemoved: event('onRemoved'),
    onMoved: event('onMoved'), onAttached: event('onAttached'), onDetached: event('onDetached'), onZoomChange: event('onZoomChange'),
  },
  scripting: {
    executeScript: async ({ target, func }) => {
      if (func?.name === 'sleepInPage') return [{ frameId: 0, result: { top: true, ...fake.page(target.tabId) } }];
      return [{ result: true }];
    },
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

// Window 1: a (in front), b, c in Work; d in Personal. Window 2: e (Work).
const OPEN = [
  { id: 1, windowId: 1, url: 'https://a.test/', title: 'A', index: 0, active: true },
  { id: 2, windowId: 1, url: 'https://b.test/', title: 'B', index: 1, active: false },
  { id: 3, windowId: 1, url: 'https://c.test/', title: 'C', index: 2, active: false },
  { id: 4, windowId: 1, url: 'https://d.test/', title: 'D', index: 3, active: false },
  { id: 5, windowId: 2, url: 'https://e.test/', title: 'E', index: 0, active: true },
];
for (const t of OPEN) fake.tabs.set(t.id, { status: 'complete', ...t });
fake.session.alive = true; // not a relaunch: the ids are this session's
fake.session.since = 1;
fake.session.startWorkAt = Date.now(); // no start-up work (onboarding, archive) in the way

const sender = (id: number) => ({ tab: { ...fake.tabs.get(id) }, url: fake.tabs.get(id)?.url });
// The background's answer (Margin's own protocol: any, as types/browser.d.ts has it).
type Reply = { ok: boolean, result?: any, error?: string };
function ask(type: string, payload: Record<string, unknown> = {}, from = 1) {
  return new Promise<Reply>((resolve) => {
    listeners.onMessage[0]({ type, ...payload }, sender(from), (reply: Reply) => resolve(reply));
  });
}

await import('../extension/background.ts');
const store = await import('../extension/background/store.ts');
const M = await import('../extension/state/model.ts');
const V = await import('../extension/shared/view.ts');
const { setSleepTiming } = await import('../extension/background/sleep.ts');
const { capabilities } = await import('../extension/shared/capabilities.ts');
setSleepTiming({ gapMs: 1, askMs: 100 });

// Spaces as the test wants them, once the first sync is through.
for (let i = 0; i < 100 && !store.isSynced(); i++) await sleep(10);
assert.ok(store.isSynced(), 'synced');
await store.mutate((s) => {
  let next = M.createSpace(s, { id: 'work', name: 'Work', emoji: '💼', color: '#0984e3' });
  for (const id of [1, 2, 3, 5]) next = M.moveTab(next, id, 'work');
  next = M.moveTab(next, 4, 'personal');
  next = M.setActiveSpace(M.setActiveSpace(next, 1, 'work'), 2, 'work');
  return next;
});
const settled = () => sleep(30);
const state = () => store.load();

test('a tab closed on its own (⌘W, Safari\'s tab bar) goes to the archive; one lost with its window stays, not open, in its space', async () => {
  const before = await state();
  const cMid = before.tabs[3].mid;
  await closeInSafari(2, false);
  await settled();
  let s = await state();
  assert.equal(s.tabs[2], undefined);
  assert.deepEqual(s.archive.map((a) => a.url), ['https://b.test/'], 'archived');
  assert.equal(Object.values(s.keptTabs).some((k) => k.url === 'https://b.test/'), false);
  await closeInSafari(3, true);
  await settled();
  s = await state();
  const kept = Object.values(s.keptTabs).find((k) => k.url === 'https://c.test/');
  assert.ok(kept, 'kept');
  assert.deepEqual([kept.id, kept.spaceId, kept.why], [cMid, 'work', 'window']);
  assert.equal(s.archive.length, 1, 'not archived');
  // Drawn in every window showing Work, not open.
  for (const [windowId, tabId] of [[1, 1], [2, 5]]) assert.ok(V.sidebar(s, windowId, tabId).tabs.some((t) => t.id === cMid && t.kept), `window ${windowId}`);
});

test('a tab that isn\'t open, clicked: it opens in the window where it was clicked, at its place in the tab strip, as the same Margin tab', async () => {
  // Put c back between a and d first (it was lost with its window).
  const s0 = await state();
  const kept = Object.values(s0.keptTabs).find((k) => k.url === 'https://c.test/')!; // (kept by the test before)
  fake.created.length = 0;
  const reply = await ask('activateTab', { tabId: kept.id }, 1);
  assert.equal(reply.ok, true, JSON.stringify(reply));
  await settled();
  assert.deepEqual(fake.created, [{ windowId: 1, url: 'https://c.test/', index: 1, active: true }], 'in window 1, before d (placed after it): a, c, d');
  const s = await state();
  const opened = Object.values(s.tabs).find((t) => t.url === 'https://c.test/')!;
  assert.equal(reply.result.shown, opened.id);
  assert.equal(opened.mid, kept.id, 'the same Margin tab');
  assert.equal(s.tabSpace[opened.id], 'work');
  assert.equal(s.keptTabs[kept.id], undefined, 'open now');
  // (A row read for its window: a kept one has none.)
  assert.deepEqual(V.sidebar(s, 1, opened.id).tabs.filter((t: { id: number | string, windowId?: number }) => t.windowId === 1).map((t) => t.url), ['https://c.test/', 'https://a.test/'], 'its place kept (Work: c above a; e, window 2\'s, is listed too)');
  // From another window (Margin.app names the window): it opens there.
  await closeInSafari(opened.id, true);
  await settled();
  fake.created.length = 0;
  const again = Object.values((await state()).keptTabs).find((k) => k.url === 'https://c.test/')!;
  const there = await ask('activateTab', { tabId: again.id, windowId: 2 }, 1);
  assert.equal(there.ok, true);
  assert.equal(fake.created[0].windowId, 2);
  await settled();
  const s2 = await state();
  assert.equal(Object.values(s2.tabs).find((t) => t.url === 'https://c.test/')?.windowId, 2);
});

test('the same saved tab asked for twice at once (one ask naming a window, one not): one browser tab, shown to both', async () => {
  // c is open in window 2 (the test before): closed with its window, it's saved again.
  const open = Object.values((await state()).tabs).find((t) => t.url === 'https://c.test/')!;
  await closeInSafari(open.id, true);
  await settled();
  const kept = Object.values((await state()).keptTabs).find((k) => k.url === 'https://c.test/')!;
  fake.created.length = 0;
  const [a, b] = await Promise.all([ask('activateTab', { tabId: kept.id }, 1), ask('activateTab', { tabId: kept.id, windowId: 2 }, 1)]);
  await settled();
  assert.equal(a.ok && b.ok, true, JSON.stringify([a, b]));
  assert.equal(fake.created.length, 1, `one browser tab made: ${JSON.stringify(fake.created)}`);
  assert.equal(a.result.shown, b.result.shown, 'both asks shown the same tab');
  const s = await state();
  assert.equal(Object.values(s.tabs).filter((t) => t.mid === kept.id).length, 1, 'one tab is that Margin tab');
});

test('a tab that isn\'t open: closed from Margin it goes to the archive; pinned, its pin is it from then on; moved to another space', async () => {
  const c = Object.values((await state()).tabs).find((t) => t.url === 'https://c.test/')!;
  await closeInSafari(c.id, true);
  await settled();
  let kept = Object.values((await state()).keptTabs).find((k) => k.url === 'https://c.test/')!;
  assert.equal((await ask('moveTabToSpace', { tabId: kept.id, spaceId: 'personal' })).ok, true);
  assert.equal((await state()).keptTabs[kept.id].spaceId, 'personal');
  assert.equal((await ask('closeTab', { tabId: kept.id })).ok, true);
  let s = await state();
  assert.equal(s.keptTabs[kept.id], undefined);
  assert.equal(s.archive[0].url, 'https://c.test/');
  assert.equal(s.archive[0].spaceId, 'personal');
  // Another kept, then pinned.
  await closeInSafari(4, true);
  await settled();
  kept = Object.values((await state()).keptTabs).find((k) => k.url === 'https://d.test/')!;
  const pinned = await ask('pinTab', { tabId: kept.id });
  assert.equal(pinned.ok, true);
  s = await state();
  assert.equal(s.keptTabs[kept.id], undefined, 'the pin is it');
  assert.deepEqual(s.pins.map((p) => [p.url, p.spaceId]), [['https://d.test/', 'personal']]);
});

test('a pin whose tab isn\'t open opens as that Margin tab (one kept from before it was pinned)', async () => {
  const s0 = await state();
  // A kept tab in Work at a pinned address (kept before the pin was made).
  await store.mutate((s) => ({ ...s, keptTabs: { ...s.keptTabs, 't-pinned1': { id: 't-pinned1', url: 'https://p.test/', title: 'P', favIconUrl: '', spaceId: 'work', order: 0.5, lastActive: 1, keptAt: 1, why: 'window' } }, pins: [...s.pins, { id: 'pp', spaceId: 'work', url: 'https://p.test/', title: 'P' }] }));
  assert.ok(s0);
  const reply = await ask('openPin', { pinId: 'pp', windowId: 1 });
  assert.equal(reply.ok, true);
  await settled();
  const s = await state();
  const t = Object.values(s.tabs).find((x) => x.url === 'https://p.test/')!;
  assert.equal(t.mid, 't-pinned1');
  assert.equal(s.keptTabs['t-pinned1'], undefined);
});

test('auto-archive: a tab unused for archiveAfterHours, open in a window the app said it draws, goes to the archive; one that isn\'t open stays kept (in no window of Margin\'s)', async () => {
  const old = Date.now() - 13 * 3600_000;
  await store.mutate((s) => ({ ...s, keptTabs: { ...s.keptTabs, 't-old1': { id: 't-old1', url: 'https://old.test/', title: 'Old', favIconUrl: '', spaceId: 'work', order: 0.1, lastActive: old, keptAt: old, why: 'window' } } }));
  // (Linked to an app that said it draws the windows (`drawn` true) and doesn't host them: the copy keeps its own tabs
  // there. Not linked, in the person's own window, a hosted copy: nothing archived, tests/outside-margin.test.ts.)
  const { appLink } = await import('../extension/background/app-link.ts');
  const drawn = appLink.drawn;
  appLink.drawn = () => true;
  try {
    await (globalThis.margin.archiveNow as () => Promise<number>)(); // (background.ts's console helper)
  } finally {
    appLink.drawn = drawn;
  }
  const s = await state();
  assert.ok(s.keptTabs['t-old1'], 'not open: kept');
  assert.ok(!s.archive.some((a) => a.url === 'https://old.test/'));
});

test('sleep (Safari): a tab unused for sleepAfterHours is closed by Margin and kept, not open, in its space; the tab in front, one with a draft, one playing and the never-sleep list stay open', async () => {
  assert.equal(capabilities.sleepTabs, 'close');
  for (const t of [
    { id: 20, windowId: 1, url: 'https://s1.test/', title: 'S1', index: 10 },
    { id: 21, windowId: 1, url: 'https://draft.test/', title: 'Draft', index: 11 },
    { id: 22, windowId: 1, url: 'https://music.test/', title: 'Music', index: 12, audible: true },
    { id: 23, windowId: 1, url: 'https://never.test/', title: 'Never', index: 13 },
  ]) {
    fake.tabs.set(t.id, { status: 'complete', active: false, ...t });
    await fire('onCreated', { ...fake.tabs.get(t.id) });
  }
  await settled();
  await store.mutate((s) => ({ ...s, settings: { ...s.settings, neverSleepSites: ['never.test'] } }));
  const s1 = (await state()).tabs[20];
  fake.page = (tabId) => (tabId === 21 ? { ok: false, why: 'edited', judged: 'margin' } : { ok: true, judged: 'margin' });
  fake.removed.length = 0;
  const fronts = [...fake.tabs.values()].filter((t) => t.active).map((t) => t.id);
  const result = await ask('sleepNow', { afterMs: 1 });
  assert.equal(result.ok, true, JSON.stringify(result));
  await settled();
  const s = await state();
  assert.ok(fake.removed.includes(20), 'closed');
  assert.equal(s.tabs[20], undefined);
  const kept = s.keptTabs[s1.mid!]; // (every open tab has its Margin id)
  assert.ok(kept, 'its Margin tab kept');
  assert.deepEqual([kept.url, kept.why, kept.spaceId], ['https://s1.test/', 'sleep', 'work']);
  assert.equal(s.archive.some((a) => a.url === 'https://s1.test/'), false, 'not archived');
  for (const id of [21, 22, 23]) assert.ok(s.tabs[id], `tab ${id} still open`);
  for (const id of fronts) assert.ok(s.tabs[id] && !fake.removed.includes(id), 'never the tab in front of a window');
});

test('the queue for Margin.app: each change made since the data set\'s times began, with its time; nothing from before', async () => {
  const before = Date.now();
  const queued = await store.pendingQueue(before - 1);
  assert.deepEqual(queued, [], 'nothing since');
  await ask('createSpace', { name: 'Reading' });
  const s = await state();
  const reading = s.spaces.find((sp) => sp.name === 'Reading')!;
  const after = await store.pendingQueue(before - 1);
  const change = after.find((c) => c.collection === 'spaces' && c.id === reading.id);
  assert.ok(change, JSON.stringify(after));
  assert.ok(change.updatedAt >= before);
  assert.deepEqual((change as { value: unknown }).value, { name: 'Reading', emoji: '✨', color: '#00b894', order: s.spaces.length - 1 });
  await ask('deleteSpace', { spaceId: reading.id });
  const gone = (await store.pendingQueue(before - 1)).find((c) => c.collection === 'spaces' && c.id === reading.id);
  assert.equal((gone as { deleted?: true }).deleted, true, 'a tombstone');
  // Stored (the queue lasts across the background's restarts).
  await sleep(1700); // (written a moment after the state: background/store.ts)
  assert.ok(fake.local['dataMeta:spaces'].gone[reading.id] >= before);
  // The base (what the cache had when its times began) isn't queued: it's at 0.
  const all = await store.pendingQueue(0);
  assert.equal(all.some((c) => c.collection === 'spaces' && c.id === 'personal'), false);
});

test('Margin.app\'s data (background/link.ts): its data set becomes the cache with its times, its changes merged by time, this copy\'s changes told as they\'re written', async () => {
  // Data changes as the store tells them (background/store.ts onDataChanges).
  const told: { collection: string, id: string, updatedAt: number, value?: any, deleted?: boolean }[] = [];
  const off = store.onDataChanges((changes) => told.push(...changes));
  try {
    const t0 = Date.now();
    const T = t0 - 60_000; // (the app's times: a minute ago, within the tombstones' keep)
    // The app's whole set: a space and a pin it has, the spaces this copy has (one it left out
    // would move this copy's tabs in it to another: a change of this copy's).
    const s0 = await state();
    const mine = Object.fromEntries(s0.spaces.map((sp, i) => [sp.id, { updatedAt: T + 1000, value: { name: sp.name, emoji: sp.emoji ?? '', color: sp.color ?? '', order: i } }]));
    const set = { format: 1, items: {
      spaces: { ...mine, 'from-app': { updatedAt: T + 2000, value: { name: 'From the app', emoji: '📦', color: '#123456', order: s0.spaces.length } } },
      pins: { 'pin-app': { updatedAt: T + 2000, value: { spaceId: 'from-app', url: 'https://pinned.test/', title: 'Pinned', folderId: null, pos: 0 } } },
    } };
    await store.adoptDataSet(() => set);
    const s1 = await state();
    assert.ok(s1.spaces.some((sp) => sp.id === 'from-app' && sp.name === 'From the app'), 'the app\'s space is here');
    assert.ok(s1.pins.some((p) => p.id === 'pin-app'), 'and its pin');
    const metas = store.dataMetas();
    assert.equal(metas.spaces.items['from-app'][0], T + 2000, 'with the app\'s time, not now');
    assert.equal(metas.pins.items['pin-app'][0], T + 2000);
    // (The empty list typed: deepEqual narrows what it checks to the type of what it expects.)
    assert.deepEqual(told, [] as typeof told, 'nothing it sent is told back as this copy\'s change');
    assert.equal((await store.pendingQueue(t0 - 1)).filter((c) => c.id === 'from-app' || c.id === 'pin-app').length, 0, 'nor queued');
    // The app's own changes: a newer one wins, an older one doesn't.
    await store.takeDataChanges([
      { collection: 'spaces', id: 'from-app', updatedAt: T + 3000, value: { name: 'Renamed in the app', emoji: '📦', color: '#123456', order: 1 } },
      { collection: 'pins', id: 'pin-app', updatedAt: T + 1500, deleted: true },
    ]);
    const s2 = await state();
    assert.equal(s2.spaces.find((sp) => sp.id === 'from-app')!.name, 'Renamed in the app');
    assert.ok(s2.pins.some((p) => p.id === 'pin-app'), 'an older deletion: the pin stays');
    await store.takeDataChanges([{ collection: 'pins', id: 'pin-app', updatedAt: T + 4000, deleted: true }]);
    assert.ok(!(await state()).pins.some((p) => p.id === 'pin-app'), 'a newer deletion: gone');
    assert.equal(store.dataMetas().pins.gone['pin-app'], T + 4000, 'its tombstone with the app\'s time');
    assert.deepEqual(told, [] as typeof told, 'still nothing told back');
    // A change of this copy's: told as it's written, with its time.
    await ask('renameSpace', { spaceId: 'from-app', name: 'Renamed here' });
    for (let i = 0; i < 50 && !told.length; i++) await sleep(10);
    const change = told.find((c) => c.collection === 'spaces' && c.id === 'from-app');
    assert.ok(change && change.updatedAt >= t0 && change.value.name === 'Renamed here', JSON.stringify(told));
  } finally {
    off();
  }
});

test('Margin.app\'s data: an item the cache has that disagrees with the app\'s set (a live change it hasn\'t heard) keeps a time of its own, and is queued', () => {
  const meta = { items: { a: [10, 'xxxxxxxx'] }, gone: { z: 5 } };
  const next = store.metaFromSet(meta, { a: { t: 'live' }, b: { x: 1 } }, { a: { updatedAt: 50, value: { t: 'old' } }, b: { updatedAt: 60, value: { x: 1 } }, c: { updatedAt: 70, deleted: true } }, 99);
  assert.equal(next.items.a[0], 99, 'a differs: now');
  assert.equal(next.items.b[0], 60, 'b agrees: the app\'s time');
  assert.deepEqual(next.gone, { z: 5, c: 70 }, 'tombstones: this copy\'s still gone, and the app\'s');
  const same = store.metaFromSet(null, { k: { b: 2, a: 1 } }, { k: { updatedAt: 7, value: { a: 1, b: 2 } } }, 99);
  assert.equal(same.items.k[0], 7, 'the same value with its keys in another order agrees');
});

test('Margin.app\'s data: its snapshot taken with this copy\'s changes since its hello on top, and what it left out kept as this copy has it', async () => {
  const s0 = await state();
  const T = Date.now() - 30_000;
  await ask('createSpace', { name: 'Kept here' });
  const kept = (await state()).spaces.find((sp) => sp.name === 'Kept here')!;
  const spaces = Object.fromEntries(s0.spaces.map((sp, i) => [sp.id, { updatedAt: T, value: { name: sp.name, emoji: sp.emoji ?? '', color: sp.color ?? '', order: i } }]));
  // The app's set renames the first space; this copy renamed it since (a newer change), and the app left `kept` out.
  const first = s0.spaces[0];
  spaces[first.id] = { updatedAt: T + 1, value: { ...spaces[first.id].value, name: 'App name' } };
  await store.adoptAppSet({ format: 1, items: { spaces } }, {
    changes: [{ collection: 'spaces', id: first.id, updatedAt: T + 5, value: { ...spaces[first.id].value, name: 'Newer here' } }],
    omitted: [['spaces', kept.id]],
  });
  const s1 = await state();
  assert.equal(s1.spaces.find((sp) => sp.id === first.id)!.name, 'Newer here', 'the change since the hello stays');
  assert.ok(s1.spaces.some((sp) => sp.id === kept.id), 'the item left out is kept');
});

test('createFolder with a tab id that isn\'t a tab\'s (not a whole number): a folder all the same, nothing thrown', async () => {
  const reply = await ask('createFolder', { windowId: 1, tabId: 1.5, name: 'Odd' }, 1);
  assert.equal(reply.ok, true, JSON.stringify(reply));
  await settled();
  assert.ok((await state()).folders.some((f) => f.name === 'Odd'));
});
