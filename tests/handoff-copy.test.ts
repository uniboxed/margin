// The windows calls Margin.app makes through a copy (background/handoff.ts), against the real background
// with a fake of Safari's API: setWindowState and closeWindow refused past their notAfter and busy while
// another for the window is pending, setWindowState waiting for the state to land and sending the window
// list at once; newWindow; and hostFocusWindow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startFakeApp } from './fake-app.ts';
import { fakeBrowser, type FakeBrowserApi } from './fake-browser.ts';
import { elapse, untilOr } from './support/wait.ts';
import { motion } from './support/motion.ts';


// Every event's listeners, by the event's name: each called with what that event gives.
const listeners: Record<string, ((...args: any[]) => unknown)[]> = {};
const event = (name: string) => ({ addListener: (fn: (...args: any[]) => unknown) => (listeners[name] ??= []).push(fn), removeListener() {}, hasListener: () => false });
const fire = (name: string, ...args: unknown[]) => Promise.all((listeners[name] ?? []).map((fn) => fn(...args)));
const pick = (store: Record<string, any>, keys?: string | string[] | Record<string, any> | null) => {
  if (keys == null) return structuredClone(store);
  const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
  return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
};

// Safari's windows: id → { id, state, focused, left, top, width, height }. A windows.update's state
// lands `landMs` after it's answered (a full-screen change animates); `holdUpdate`: the next update is
// answered only when `release()` is called (one stuck behind a hung tab). `drafts(tabId)`: what the
// draft check finds in that tab ('draft', 'none', 'never': no answer, 'error': no script there).
const fake = {
  tabs: new Map<number, BrowserTab>(), windows: new Map<number, BrowserWindow>(), local: {} as Record<string, any>, session: {} as Record<string, any>, // stored JSON
  windowUpdates: [] as ({ id: number } & Record<string, unknown>)[], tabUpdates: [] as ({ id: number } & Record<string, unknown>)[],
  removedWindows: [] as number[], created: [] as number[], createdWith: [] as any[], scripts: [] as { tabId: number, args?: any[], allFrames: boolean }[],
  landMs: 0, holdUpdate: false, release: (() => {}) as (value?: unknown) => void,
  probe: (_tabId: number, _m: any) => (undefined as any),
  drafts: (_tabId: number) => 'none',
  denied: new Set<string>(),
};
const win = (id: number, extra: Partial<BrowserWindow> = {}): BrowserWindow => ({ id, state: 'fullscreen', focused: false, left: 0, top: 0, width: 1512, height: 982, ...extra });
// Every fetch answered with an empty document: only what Margin reads of a response.
globalThis.fetch = (async () => ({ ok: true, text: async () => '{}', json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) })) as unknown as typeof fetch;
globalThis.chrome = fakeBrowser({
  runtime: {
    id: 'test', getURL: (p) => `safari-web-extension://test/${p}`, getManifest: () => ({ version: '0', content_scripts: [{ js: ['content.js'] }] }),
    onInstalled: event('onInstalled'), onStartup: event('onStartup'), onMessage: event('onMessage'), sendMessage: async () => undefined, sendNativeMessage: async () => undefined,
  },
  // Margin asks by origin.
  permissions: { contains: async ({ origins: [o] }: { origins: string[] }) => ![...fake.denied].some((d) => o.includes(d)), onAdded: event('pAdded'), onRemoved: event('pRemoved') },
  alarms: { get: async () => ({}), create: async () => {}, onAlarm: event('onAlarm') }, // (no clear: Margin never calls it)
  commands: { onCommand: event('onCommand') },
  windows: {
    get: async (id) => { const w = fake.windows.get(id); if (!w) throw new Error(`No window with id: ${id}`); return { ...w }; },
    getAll: async () => [...fake.windows.values()].map((w) => ({ ...w })),
    getLastFocused: async () => ({ ...[...fake.windows.values()].find((w) => w.focused) ?? fake.windows.get(1) }),
    update: async (id, props) => {
      const w = fake.windows.get(id);
      if (!w) throw new Error(`No window with id: ${id}`);
      fake.windowUpdates.push({ id, ...props });
      if (fake.holdUpdate) {
        fake.holdUpdate = false;
        await new Promise((resolve) => { fake.release = resolve; });
      }
      if (props.focused) for (const other of fake.windows.values()) other.focused = other.id === id;
      if (props.state) setTimeout(() => { w.state = props.state; }, fake.landMs);
      return { ...w };
    },
    create: async (props) => {
      const id = 100 + fake.windows.size;
      fake.createdWith.push(props);
      const w = win(id, { state: props.state ?? 'normal', focused: props.focused !== false, left: 10, top: 25, width: 1200, height: 800 });
      fake.windows.set(id, w);
      // (One address, as Margin opens them.)
      const tab = { id: id * 10, windowId: id, url: (props.url ?? 'safari-web-extension://test/newtab/newtab.html') as string, title: '', index: 0, active: true, status: 'loading' };
      fake.tabs.set(tab.id, tab);
      return { ...w, tabs: [{ ...tab }] };
    },
    remove: async (id) => { fake.removedWindows.push(id); fake.windows.delete(id); },
    onFocusChanged: event('onFocusChanged'), onRemoved: event('wRemoved'), onBoundsChanged: event('wBounds'), onCreated: event('wCreated'),
  },
  tabs: {
    get: async (id) => { const t = fake.tabs.get(id); if (!t) throw new Error(`No tab with id: ${id}`); return { ...t }; },
    query: async (filter = {}) => [...fake.tabs.values()].filter((t) => (filter.active == null || t.active === filter.active) && (filter.windowId == null || t.windowId === filter.windowId)).map((t) => ({ ...t })),
    update: async (id, props) => {
      const tab = fake.tabs.get(id);
      if (!tab) throw new Error(`No tab with id: ${id}`);
      fake.tabUpdates.push({ id, ...props });
      if (props.active) for (const t of fake.tabs.values()) if (t.windowId === tab.windowId) t.active = t.id === id;
      return { ...tab };
    },
    create: async ({ windowId, url }) => {
      const tab = { id: 900 + fake.created.length, windowId: windowId ?? 1, url, title: '', index: 9, active: false, status: 'loading' };
      fake.tabs.set(tab.id, tab);
      fake.created.push(tab.id);
      return { ...tab };
    },
    remove: async () => {},
    sendMessage: async (tabId, message) => (message?.type === 'frameProbe' ? fake.probe(tabId, message) : undefined),
    getZoom: async () => 1, getZoomSettings: async () => ({ defaultZoomFactor: 1 }), reload: async () => {},
    onActivated: event('onActivated'), onCreated: event('onCreated'), onUpdated: event('onUpdated'), onRemoved: event('onRemoved'),
    onMoved: event('onMoved'), onAttached: event('onAttached'), onDetached: event('onDetached'), onZoomChange: event('onZoomChange'), onReplaced: event('onReplaced'),
  },
  scripting: {
    executeScript: async ({ target, func, args }) => {
      if (func?.name !== 'sleepInPage') return [{ result: true }];
      fake.scripts.push({ tabId: target.tabId, args, allFrames: !!target.allFrames });
      const said = fake.drafts(target.tabId);
      if (said === 'never') return new Promise(() => {});
      if (said === 'error') throw new Error('Could not execute script on this tab');
      return [{ frameId: 0, result: said === 'draft' ? { ok: false, why: 'edited', judged: 'margin', top: true } : { ok: true, judged: 'margin', top: true, foreign: 0 } }];
    },
    getRegisteredContentScripts: async () => [], registerContentScripts: async () => {}, unregisterContentScripts: async () => {}, updateContentScripts: async () => {},
  },
  storage: {
    local: {
      get: async (keys) => pick(fake.local, keys),
      set: async (items) => {
        const changes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { oldValue: fake.local[k], newValue: structuredClone(v) }]));
        Object.assign(fake.local, structuredClone(items));
        void fire('sChanged', changes, 'local');
      },
      remove: async (keys) => { for (const k of ([] as string[]).concat(keys)) delete fake.local[k]; },
    },
    session: { get: async (keys) => pick(fake.session, keys), set: async (items) => { Object.assign(fake.session, structuredClone(items)); }, remove: async () => {} },
    onChanged: event('sChanged'),
  },
});

// Window 1: the profile's own window, shown. Window 2: parked (out of sight). Window 3: the person's
// own second window (never parked).
fake.windows.set(1, win(1, { focused: true }));
fake.windows.set(2, win(2, { state: 'normal' }));
fake.windows.set(3, win(3, { state: 'normal' }));
fake.tabs.set(1, { id: 1, windowId: 1, url: 'https://a.test/', title: 'A', index: 0, active: true, status: 'complete' });
fake.tabs.set(2, { id: 2, windowId: 1, url: 'https://b.test/', title: 'B', index: 1, active: false, status: 'complete' });
fake.tabs.set(21, { id: 21, windowId: 2, url: 'https://p.test/', title: 'P', index: 0, active: true, status: 'complete' });
fake.tabs.set(22, { id: 22, windowId: 2, url: 'https://pin.test/', title: 'Pin', index: 1, active: false, status: 'complete' });
fake.tabs.set(31, { id: 31, windowId: 3, url: 'https://pin.test/', title: 'Pin', index: 0, active: true, status: 'complete' });
fake.session.alive = true;
fake.session.since = 1;
fake.session.startWorkAt = Date.now();

const store = await import('../extension/background/store.ts');
const { appLink } = await import('../extension/background/app-link.ts');

// Hold the session marker read across startup. A restored page's repair mustn't block the link.
const marker = Promise.withResolvers<void>();
const area = globalThis.chrome.storage.session!;
const get = area.get;
let reading = false, linkedAfterSync = false;
area.get = async (keys) => {
  if (keys === 'alive') { reading = true; await marker.promise; }
  return get(keys);
};
const start = appLink.start;
appLink.start = async (options) => {
  linkedAfterSync = store.isSynced();
  await start(options);
};
await import('../extension/background.ts');
await untilOr(() => reading && linkedAfterSync, { timeout: 1000, interval: 10 });
const overlapped = reading && linkedAfterSync;
marker.resolve();
area.get = get;
appLink.start = start;
test('startup: the native link starts after sync even with the tab repair marker still pending', () => {
  assert.ok(overlapped);
});
const { handlers } = await import('../extension/background/handlers.ts');
const { setHandoffTiming } = await import('../extension/background/handoff.ts');
type Said = import('../extension/background/link.ts').Said;
type FakeApp = Awaited<ReturnType<typeof startFakeApp>>;
// The windows calls' answers as each test reads them: refused (late, or busy), or the window's state.
type Refused = { refused?: string, pastMs?: number, busy?: boolean };
type Landed = { windowId: number, state: string | null, landedAt?: number, timedOut?: boolean };
await untilOr(() => store.isSynced(), { timeout: 1000, interval: 10 });
assert.ok(store.isSynced(), 'synced');
setHandoffTiming({ pollMs: 10, landMs: 300, focusOwnMs: 150 });

// The link's word, as the background's link object would have it: its notes and its window list sent now.
const said = { notes: [] as string[], windowsNow: 0 };
appLink.note = (...args) => { said.notes.push(args.join(' ')); };
appLink.windowsNow = async () => { said.windowsNow++; };
const fresh = () => { said.notes.length = 0; said.windowsNow = 0; fake.windowUpdates.length = 0; fake.tabUpdates.length = 0; };

// ---- the windows calls ------------------------------------------------------------------------

test('setWindowState: past notAfter, refused with nothing called; in time, Safari asked once, answered when the state lands, the window list sent at once', async () => {
  fresh();
  fake.windows.get(2)!.state = 'normal';
  const late = (await handlers.setWindowState({ windowId: 2, state: 'fullscreen', focused: true, notAfter: Date.now() - 210 })) as Refused;
  assert.equal(late.refused, 'late');
  assert.ok(late.pastMs! >= 210 && late.pastMs! < 400, `${late.pastMs} ms past`);
  assert.deepEqual(fake.windowUpdates, [], 'nothing called');
  assert.ok(said.notes.some((n) => /^setWindowState window 2: refused, \d+ ms past notAfter$/.test(n)), 'the log: ids and milliseconds only');

  fake.landMs = 60;
  const started = Date.now();
  const landed = (await handlers.setWindowState({ windowId: 2, state: 'fullscreen', focused: true, notAfter: Date.now() + 1500 })) as Landed;
  assert.equal(landed.windowId, 2);
  assert.equal(landed.state, 'fullscreen');
  assert.ok(landed.landedAt! >= started + 60, 'answered once Safari says it\'s there, not at the update');
  assert.deepEqual(fake.windowUpdates, [{ id: 2, state: 'fullscreen', focused: true }], 'one call, focused as asked');
  assert.equal(said.windowsNow, 1, 'the window list sent at once');

  fresh();
  await handlers.setWindowState({ windowId: 2, state: 'normal', notAfter: Date.now() + 1500 });
  assert.deepEqual(fake.windowUpdates, [{ id: 2, state: 'normal' }], 'normal: focus left alone');
  fake.landMs = 0;
});

test('setWindowState with land: false (a window Margin.app hosts): answered as Safari takes the ask, no wait for a state that never lands there, the window free for the next call at once', async (t) => {
  fresh();
  fake.windows.get(2)!.state = 'normal';
  fake.landMs = 10_000; // (Safari never says fullscreen for a window the app moves out of its full-screen Space)
  const started = Date.now();
  const answer = await handlers.setWindowState({ windowId: 2, state: 'fullscreen', focused: true, notAfter: Date.now() + 1500, land: false });
  const took = Date.now() - started;
  assert.deepEqual(answer, { windowId: 2, state: 'fullscreen', asked: true });
  await motion(t, 'answered within 200 ms, not after the 3 s (here 300 ms) a state takes to be given up on', () => assert.ok(took < 200, `${took} ms`));
  assert.deepEqual(fake.windowUpdates, [{ id: 2, state: 'fullscreen', focused: true }], 'Safari asked once');
  assert.equal(said.windowsNow, 1, 'the window list sent at once');
  assert.ok(said.notes.some((n) => /^setWindowState window 2: fullscreen asked \(\d+ ms\)$/.test(n)), `the log: ${said.notes.join(' | ')}`);
  // (The call before isn't pending any more: the next one for that window is taken, not busy. Before, it was busy for
  // the whole wait: a placing begun within 3 s of the last one never got its exit asked.)
  const next = await handlers.setWindowState({ windowId: 2, state: 'normal', notAfter: Date.now() + 1500, land: false });
  assert.deepEqual(next, { windowId: 2, state: 'normal', asked: true });
  assert.deepEqual(fake.windowUpdates.map((u) => u.state), ['fullscreen', 'normal']);
  fake.landMs = 0;
  fake.windows.get(2)!.state = 'normal';
});

test('setWindowState: a state that never lands answers timedOut after its 3 s (here shortened); a window gone fails', async () => {
  fresh();
  fake.landMs = 10_000;
  fake.windows.get(3)!.state = 'normal';
  const t0 = Date.now();
  const answer = await handlers.setWindowState({ windowId: 3, state: 'fullscreen', notAfter: Date.now() + 1500 });
  assert.deepEqual(answer, { windowId: 3, state: 'fullscreen', timedOut: true });
  assert.ok(Date.now() - t0 >= 290, 'waited its whole time');
  assert.equal(said.windowsNow, 1);
  fake.landMs = 0;
  fake.windows.get(3)!.state = 'normal';
  await assert.rejects(handlers.setWindowState({ windowId: 77, state: 'normal', notAfter: Date.now() + 1500 }), /No window/);
  await assert.rejects(handlers.setWindowState({ windowId: 3, state: 'minimized' as string as 'normal', notAfter: Date.now() + 1500 }), /no such window state/); // (one the app may send)
});

test('one windows call per window: a second setWindowState or closeWindow while one is pending is busy, nothing called; another window\'s runs; late comes before busy', async () => {
  fresh();
  fake.windows.get(2)!.state = 'normal';
  fake.holdUpdate = true;
  const first = handlers.setWindowState({ windowId: 2, state: 'fullscreen', notAfter: Date.now() + 5000 });
  await elapse(10, 'unexamined: was a fixed wait');
  assert.equal(fake.windowUpdates.length, 1);
  assert.deepEqual(await handlers.setWindowState({ windowId: 2, state: 'normal', notAfter: Date.now() + 5000 }), { busy: true });
  assert.deepEqual(await handlers.closeWindow({ windowId: 2, notAfter: Date.now() + 5000 }), { busy: true });
  assert.equal(((await handlers.closeWindow({ windowId: 2, notAfter: Date.now() - 50 })) as Refused).refused, 'late', 'late, though busy too');
  assert.equal(fake.windowUpdates.length, 1, 'none of them called Safari');
  assert.deepEqual(fake.removedWindows, []);
  assert.ok(said.notes.some((n) => n === 'closeWindow window 2: busy (a windows call for it is still pending)'));
  fake.windows.set(3, fake.windows.get(3) ?? win(3, { state: 'normal' }));
  const other = (await handlers.setWindowState({ windowId: 3, state: 'normal', notAfter: Date.now() + 5000 })) as Refused;
  assert.ok(!other.busy && !other.refused, 'another window: not held up');
  fake.release();
  assert.equal(((await first) as Landed).state, 'fullscreen');
  const again = (await handlers.setWindowState({ windowId: 2, state: 'fullscreen', notAfter: Date.now() + 5000 })) as Refused;
  assert.ok(!again.busy && !again.refused, 'the first one answered: free again');

  // A close with no notAfter (the host's): never busy, but pending all the same.
  fresh();
  fake.windows.set(8, win(8, { state: 'normal' }));
  fake.holdUpdate = true;
  const held = handlers.setWindowState({ windowId: 8, state: 'fullscreen', notAfter: Date.now() + 5000 });
  await elapse(10, 'unexamined: was a fixed wait');
  assert.equal(await handlers.closeWindow({ windowId: 8 }), null, 'a close with no notAfter: run');
  assert.ok(!fake.windows.has(8));
  fake.release();
  await held.catch(() => {});
  fake.windows.get(1)!.focused = true;
});

test('closeWindow: with no notAfter never late; past one, nothing called', async () => {
  fresh();
  fake.windows.set(9, win(9, { state: 'normal' }));
  assert.equal(((await handlers.closeWindow({ windowId: 9, notAfter: Date.now() - 5 })) as Refused).refused, 'late');
  assert.deepEqual(fake.windowUpdates, []);
  assert.ok(fake.windows.has(9), 'not closed');
  assert.equal(await handlers.closeWindow({ windowId: 9 }), null);
  assert.ok(!fake.windows.has(9), 'closed');
  await assert.rejects(handlers.closeWindow({} as { windowId: number }), /no window/); // (none said)
  fake.windows.get(1)!.focused = true;
});

// ---- newWindow: ⌘N (docs/BROWSER-WINDOWS.md §5) -------------------------------------------------------------

test('newWindow from a window: a window of its own in full screen like it; bounds answered, the list sent at once; nothing of the copy\'s own state written', async () => {
  fresh();
  fake.windows.get(1)!.state = 'fullscreen';
  const before = said.windowsNow;
  const stored = JSON.stringify(await store.load());
  const answer = (await handlers.newWindow({ fromWindowId: 1 }))!;
  assert.equal(answer.state, 'fullscreen', 'full screen like the window it came from');
  assert.deepEqual(answer.bounds, { left: 10, top: 25, width: 1200, height: 800 });
  assert.equal(said.windowsNow, before + 1);
  assert.equal(JSON.stringify(await store.load()), stored, 'no space or tab of the copy\'s own: the library\'s (margin-core)');
  // A normal window's: a normal window. With no window to start from, as before.
  fake.windows.get(1)!.state = 'normal';
  const normal = (await handlers.newWindow({ fromWindowId: 1 }))!;
  assert.equal(normal.state, 'normal');
  const bare = (await handlers.newWindow())!;
  assert.equal(bare.state, 'normal');
  for (const w of [answer, normal, bare]) { fake.windows.delete(w.windowId); fake.tabs.delete(w.windowId * 10); }
  fake.windows.get(1)!.state = 'fullscreen';
  fake.windows.get(1)!.focused = true;
});

test('newWindow made ready out of sight (Margin.app at its launch): a blank page, focused (a hidden Safari orders no unfocused window in); a split\'s pane window at its web page; any other address ignored', async () => {
  fresh();
  fake.createdWith = [];
  const blank = (await handlers.newWindow({ fullscreen: false, url: 'about:blank', background: true } as any))!;
  assert.deepEqual(fake.createdWith[0], { focused: true, url: 'about:blank' }, 'focused, whatever an older app asks');
  assert.equal(fake.tabs.get(blank.windowId * 10)?.url, 'about:blank', 'nothing loaded in it');
  const app = { app: true, tab: { windowId: null } } as any;
  const page = (await handlers.newWindow({ fullscreen: false, url: 'https://a.example/' }, app))!;
  assert.deepEqual(fake.createdWith[1], { focused: true, url: 'https://a.example/' }, 'a web page: a split\'s pane window or the preview card window opened at its page (docs/PEEK-SPLIT.md §2, §4)');
  const other = (await handlers.newWindow({ fullscreen: false, url: 'file:///etc/hosts' }, app))!;
  assert.deepEqual(fake.createdWith[2], { focused: true }, 'any other address ignored');
  const notApp = (await handlers.newWindow({ fullscreen: false, url: 'https://a.example/' }))!;
  assert.deepEqual(fake.createdWith[3], { focused: true }, 'a web page only when Margin.app asks');
  for (const w of [blank, page, other, notApp]) { fake.windows.delete(w.windowId); fake.tabs.delete(w.windowId * 10); }
  fake.windows.get(1)!.focused = true;
});

test('hostFocusWindow (Margin.app bringing a card\'s or pane\'s window in front, docs/PEEK-SPLIT.md): the app\'s request only, that window focused, never past notAfter', async () => {
  fresh();
  await assert.rejects(handlers.hostFocusWindow({ windowId: 2, notAfter: Date.now() + 2000 }, {} as any), /the app's request only/);
  assert.equal(fake.windowUpdates.length, 0, 'not from the app: nothing called');
  assert.deepEqual(await handlers.hostFocusWindow({ windowId: 2, notAfter: Date.now() + 2000 }, { app: true } as any), { windowId: 2, focused: true });
  assert.deepEqual(fake.windowUpdates.at(-1), { id: 2, focused: true });
  assert.equal(((await handlers.hostFocusWindow({ windowId: 2, notAfter: Date.now() - 50 }, { app: true } as any)) as Refused).refused, 'late');
  assert.equal(fake.windowUpdates.length, 1, 'late: not called');
});
