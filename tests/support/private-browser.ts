// A browser with private windows, for the add-on's tests (private-gate.test.ts, private-gate-safari.test.ts,
// private-pages.test.ts): its tabs and windows, their events, and what was found of Chromium's own ways in a trial on
// 2026-12-30. Not let into private windows, a private window is made all the same and the answer is empty, and nothing of it is
// told; an address given to a new popup before its blank page is there is lost; a tab moved into a popup keeps its page.
// Every call, stored value, fetch and console line is kept, for looking whether anything of a private page is in them.
import { fakeBrowser } from '../fake-browser.ts';

type Listener = (...args: any[]) => unknown;
type Entry = { key: string, url: string, doc?: number, how?: string };
export type FakeTab = BrowserTab & { entries: Entry[], at: number, doc: number, how: string };
type Call = { name: string, args: any[] };

const origin = (url: string) => { try { return new URL(url).origin; } catch { return url; } };
const later = (ms: number, go: () => void) => { setTimeout(go, ms).unref?.(); };

export function privateBrowser({ scheme = 'chrome-extension', access = true, more = {}, loadMs = 8 }: { scheme?: string, access?: boolean, more?: Record<string, any>, loadMs?: number } = {}) {
  const ORIGIN = `${scheme}://test/`;
  const listeners: Record<string, Listener[]> = {};
  const event = (name: string) => ({
    addListener: (fn: Listener) => { (listeners[name] ??= []).push(fn); },
    removeListener: (fn: Listener) => { listeners[name] = (listeners[name] ?? []).filter((f) => f !== fn); },
    hasListener: (fn: Listener) => !!listeners[name]?.includes(fn),
  });
  const fire = (name: string, ...args: unknown[]) => Promise.all((listeners[name] ?? []).map((fn) => fn(...args)));
  const calls: Call[] = [];
  const fetched: string[] = [];
  const lines: string[] = [];
  const posted: unknown[] = [];
  const local: Record<string, any> = {}, session: Record<string, any> = {};
  const tabs = new Map<number, FakeTab>(), windows = new Map<number, BrowserWindow>();
  const state = { access, last: 1, nextTab: 1000, nextWindow: 100, nextKey: 1, asks: null as null | ((tabId: number) => boolean), skips: false, keeps: false, loses: 0, create: null as null | ((props: any) => any), look: null as null | ((tab: FakeTab) => any) };
  // (What the extension hears of: nothing private while it isn't let in.)
  const seen = (one: { incognito?: boolean }) => state.access || one.incognito !== true;
  const says = (one: { incognito?: boolean }, name: string, ...args: unknown[]) => { if (seen(one)) void fire(name, ...args); };
  const plain = ({ entries: _e, at: _a, doc: _d, how: _h, ...tab }: FakeTab): BrowserTab => ({ ...tab });
  const note = (name: string, args: any[]) => { calls.push({ name, args: structuredClone(args.map((a) => (a && typeof a === 'object' && 'func' in a ? { ...a, func: a.func.name || 'func' } : a))) }); };

  function change(tab: FakeTab, what: BrowserTabChange) {
    Object.assign(tab, what);
    says(tab, 'onUpdated', tab.id, { ...what }, plain(tab));
  }
  /** A tab goes to an address, as by a link or a word typed: a new entry, its later ones gone. */
  function goes(id: number, url: string, { how = 'push', title = '', same = false }: { how?: string, title?: string, same?: boolean } = {}) {
    const tab = tabs.get(id)!;
    const entry = { key: `k${state.nextKey++}`, url };
    if (how === 'replace') tab.entries[tab.at] = entry;
    else { tab.entries = [...tab.entries.slice(0, tab.at + 1), entry]; tab.at++; }
    // (Safari's first page says it took the place of the blank one, which is there still.)
    arrives(tab, url, title, state.keeps && tab.at === 1 ? 'replace' : how, same);
  }
  function arrives(tab: FakeTab, url: string, title: string, how: string, same: boolean) {
    if (!same) { tab.doc += 100; tab.how = how; Object.assign(tab.entries[tab.at], { doc: tab.doc, how }); }
    change(tab, same ? { url } : { status: 'loading', url });
    if (same) return;
    later(loadMs, () => { if (tabs.get(tab.id) === tab && tab.url === url) { change(tab, { title: title || `Title of ${url}` }); change(tab, { status: 'complete' }); } });
  }
  function step(id: number, by: number) {
    const tab = tabs.get(id)!;
    if (!tab.entries[tab.at + by]) throw new Error('Cannot find a next page in history.');
    tab.at += by;
    // (Safari brings a page back as it was: how it was reached the first time is still its word, its beginning is 1 ms off, no
    // `complete` comes, and it can't be asked yet as its address is told.)
    const { doc, how, url } = tab.entries[tab.at];
    if (state.keeps && doc) {
      Object.assign(tab, { doc: doc + 1, how });
      state.loses = 1;
      return change(tab, { url, title: `Title of ${url}` });
    }
    arrives(tab, tab.entries[tab.at].url, '', 'traverse', false);
  }
  // (Chromium's own Back and Forward pass over the pages nobody clicked in: `skips`, when that's every one of them.)
  const skipped = () => { if (state.skips) throw new Error('Cannot find a next page in history.'); };
  function addWindow(props: Partial<BrowserWindow> = {}) {
    const win: BrowserWindow = { id: state.nextWindow++, state: 'normal', type: 'normal', focused: false, incognito: false, left: 10, top: 20, width: 1280, height: 800, ...props };
    windows.set(win.id, win);
    says(win, 'wCreated', { ...win });
    return win;
  }
  function addTab(windowId: number, props: Partial<BrowserTab> = {}) {
    const win = windows.get(windowId)!, url = props.url ?? '';
    const tab: FakeTab = { id: state.nextTab++, windowId, index: [...tabs.values()].filter((t) => t.windowId === windowId).length, active: true, status: 'loading', title: '', incognito: win.incognito, audible: false, mutedInfo: { muted: false }, ...props, url, entries: url ? [{ key: `k${state.nextKey++}`, url }] : [], at: url ? 0 : -1, doc: 1, how: 'push' };
    if (tab.active) for (const t of tabs.values()) if (t.windowId === windowId) t.active = false;
    tabs.set(tab.id, tab);
    says(tab, 'onCreated', plain(tab));
    says(tab, 'onActivated', { tabId: tab.id, windowId });
    later(loadMs, () => { if (tabs.get(tab.id) === tab && tab.status === 'loading' && tab.url === url) change(tab, { status: 'complete' }); });
    return tab;
  }
  function focus(id: number) {
    for (const w of windows.values()) w.focused = w.id === id;
    state.last = id;
    // (Not let in, a private window with the keys is none of its windows.)
    void fire('onFocusChanged', windows.has(id) && seen(windows.get(id)!) ? id : -1);
  }
  function dropTab(id: number, isWindowClosing = false) {
    const tab = tabs.get(id);
    if (!tab) throw new Error(`No tab with id: ${id}.`);
    tabs.delete(id);
    says(tab, 'onRemoved', id, { windowId: tab.windowId, isWindowClosing });
    if (!isWindowClosing && ![...tabs.values()].some((t) => t.windowId === tab.windowId)) dropWindow(tab.windowId);
  }
  function dropWindow(id: number) {
    const win = windows.get(id);
    if (!win) throw new Error(`No window with id: ${id}.`);
    const its = [...tabs.values()].filter((t) => t.windowId === id);
    // (A page that asks "Leave page?" keeps its window.)
    if (its.some((t) => state.asks?.(t.id))) return;
    windows.delete(id);
    for (const t of its) dropTab(t.id, true);
    says(win, 'wRemoved', id);
  }
  const tabOf = (id: number) => { const tab = tabs.get(id); if (!tab || !seen(tab)) throw new Error(`No tab with id: ${id}.`); return tab; };
  const winOf = (id: number) => { const win = windows.get(id); if (!win || !seen(win)) throw new Error(`No window with id: ${id}.`); return win; };
  const pick = (store: Record<string, any>, keys?: string | string[] | Record<string, any> | null) => {
    if (keys == null) return structuredClone(store);
    const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
  };
  const area = (store: Record<string, any>, name: string) => ({
    get: async (keys?: any) => pick(store, keys),
    set: async (items: Record<string, any>) => {
      note(`storage.${name}.set`, [items]);
      const changes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { oldValue: store[k], newValue: structuredClone(v) }]));
      Object.assign(store, structuredClone(items));
      if (name === 'local') void fire('sChanged', changes, 'local');
    },
    remove: async (keys: string | string[]) => { for (const k of ([] as string[]).concat(keys)) delete store[k]; },
  });

  const chrome = fakeBrowser({
    runtime: {
      id: 'test', getURL: (p: string) => `${ORIGIN}${p}`, getManifest: () => ({ version: '0', content_scripts: [{ js: ['content.js'] }] }),
      onInstalled: event('onInstalled'), onStartup: event('onStartup'), onMessage: event('onMessage'), sendMessage: async () => undefined, sendNativeMessage: async (_a: string, m: any) => { posted.push(m); return undefined; },
      connectNative: () => ({ postMessage: (m: any) => { posted.push(m); }, disconnect() {}, onMessage: event('pMessage'), onDisconnect: event('pGone') }) as unknown as BrowserPort,
    },
    extension: { isAllowedIncognitoAccess: async () => state.access },
    permissions: { contains: async () => true, onAdded: event('pAdded'), onRemoved: event('pRemoved') },
    alarms: { get: async () => undefined, create: async (...a: any[]) => { note('alarms.create', a); }, clear: async (...a: any[]) => { note('alarms.clear', a); return true; }, onAlarm: event('onAlarm') },
    commands: { onCommand: event('onCommand') },
    webNavigation: { onCommitted: event('navCommitted'), onCreatedNavigationTarget: event('navTarget') },
    windows: {
      get: async (id: number) => ({ ...winOf(id) }),
      getAll: async () => [...windows.values()].filter(seen).map((w) => ({ ...w })),
      getLastFocused: async () => ({ ...winOf(state.last) }),
      update: async (id: number, props: any) => { note('windows.update', [id, props]); Object.assign(winOf(id), props); if (props.focused) focus(id); return { ...winOf(id) }; },
      create: async (props: any) => {
        note('windows.create', [props]);
        const said = state.create?.(props);
        if (said !== undefined) return said;
        const { tabId, url, focused, ...rest } = props;
        const win = addWindow({ incognito: false, ...rest });
        if (tabId != null) {
          const tab = tabOf(tabId), from = tab.windowId;
          tab.windowId = win.id;
          says(tab, 'onAttached', tabId, { newWindowId: win.id, newPosition: 0 });
          if (![...tabs.values()].some((t) => t.windowId === from)) dropWindow(from);
        } else addTab(win.id, { url: url ?? `${ORIGIN}newtab/newtab.html` });
        if (focused !== false) focus(win.id);
        if (!seen(win)) return null;
        return { ...win, tabs: [...tabs.values()].filter((t) => t.windowId === win.id).map(plain) };
      },
      remove: async (id: number) => { note('windows.remove', [id]); winOf(id); dropWindow(id); },
      onFocusChanged: event('onFocusChanged'), onRemoved: event('wRemoved'), onBoundsChanged: event('wBounds'), onCreated: event('wCreated'),
    },
    tabs: {
      get: async (id: number) => plain(tabOf(id)),
      query: async (q: any = {}) => [...tabs.values()].filter((t) => seen(t) && (q.active == null || t.active === q.active) && (q.windowId == null || t.windowId === q.windowId)).map(plain),
      update: async (id: number, props: any) => {
        note('tabs.update', [id, props]);
        const tab = tabOf(id);
        if (props.muted != null) change(tab, { mutedInfo: { muted: props.muted } });
        if (props.active) { for (const t of tabs.values()) if (t.windowId === tab.windowId) t.active = t.id === id; says(tab, 'onActivated', { tabId: id, windowId: tab.windowId }); }
        if (props.url && tab.url === 'about:blank' && tab.status === 'loading') tab.status = 'unloaded'; // (lost)
        else if (props.url) goes(id, props.url);
        return plain(tab);
      },
      create: async (props: any) => { note('tabs.create', [props]); return plain(addTab(props.windowId ?? state.last, { ...props })); },
      remove: async (ids: number | number[]) => { note('tabs.remove', [ids]); for (const id of ([] as number[]).concat(ids)) { tabOf(id); dropTab(id); } },
      move: async (id: any, props: any) => { note('tabs.move', [id, props]); tabOf(id).windowId = props.windowId; return plain(tabOf(id)); },
      reload: async (id: number) => { note('tabs.reload', [id]); tabOf(id); },
      goBack: async (id: number) => { note('tabs.goBack', [id]); tabOf(id); skipped(); step(id, -1); },
      goForward: async (id: number) => { note('tabs.goForward', [id]); tabOf(id); skipped(); step(id, 1); },
      sendMessage: async (id: number, m: any) => { note('tabs.sendMessage', [id, m]); tabOf(id); return undefined; },
      captureVisibleTab: async (id?: number) => { note('tabs.captureVisibleTab', [id]); return 'data:image/jpeg;base64,AAAA'; },
      discard: async (id: number) => { note('tabs.discard', [id]); return plain(tabOf(id)); },
      getZoom: async () => 1, getZoomSettings: async () => ({ defaultZoomFactor: 1 }),
      onActivated: event('onActivated'), onCreated: event('onCreated'), onUpdated: event('onUpdated'), onRemoved: event('onRemoved'),
      onMoved: event('onMoved'), onAttached: event('onAttached'), onDetached: event('onDetached'), onZoomChange: event('onZoomChange'), onReplaced: event('onReplaced'),
    },
    scripting: {
      executeScript: async (injection) => {
        note('scripting.executeScript', [injection]);
        const tab = tabOf(injection.target.tabId);
        if (/history\.go/.test(String(injection.func))) { step(tab.id, injection.args![0] as number); return [{ frameId: 0, result: undefined }]; }
        if (injection.func?.name !== 'placeInHistory') return [{ frameId: 0, result: false }];
        if (state.loses > 0) { state.loses--; throw new Error('Cannot access contents of the page.'); }
        if (state.look) return [{ frameId: 0, result: state.look(tab) }];
        if (!/^https?:/.test(tab.url ?? '')) throw new Error('Cannot access contents of the page.');
        const its = (i: number) => tab.entries[i] && origin(tab.entries[i].url) === origin(tab.entries[tab.at].url);
        let first = tab.at, last = tab.at;
        while (its(first - 1)) first--;
        while (its(last + 1)) last++;
        return [{ frameId: 0, result: { doc: tab.doc, key: tab.entries[tab.at].key, index: tab.at - first, entries: last - first + 1, length: tab.entries.length, how: tab.how } }];
      },
      getRegisteredContentScripts: async () => [], registerContentScripts: async () => {}, unregisterContentScripts: async () => {}, updateContentScripts: async () => {},
    },
    storage: { local: area(local, 'local'), session: area(session, 'session'), onChanged: event('sChanged') },
    ...more,
  } as Parameters<typeof fakeBrowser>[0]);

  /** The page in a tab (its content script) asks the add-on something; `undefined`: it wasn't answered. */
  const ask = (tabId: number, type: string, payload: Record<string, unknown> = {}) => new Promise<any>((done) => {
    const tab = plain(tabs.get(tabId)!);
    const waits = (listeners.onMessage ?? []).map((fn) => fn({ type, ...payload }, { tab, url: tab.url, frameId: 0 }, done));
    if (!waits.includes(true)) later(20, () => done(undefined));
  });
  return { chrome, listeners, fire, calls, fetched, lines, posted, local, session, tabs, windows, state, ask, addWindow, addTab, change, goes, focus, dropTab, dropWindow };
}
export type PrivateBrowser = ReturnType<typeof privateBrowser>;

/** What the whole background needs of its world: the browser, `fetch` and the console, each kept. */
export function useBrowser(b: PrivateBrowser, userAgent: string) {
  globalThis.chrome = b.chrome;
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true });
  globalThis.fetch = (async (url: any) => {
    b.fetched.push(String(url?.url ?? url));
    return { ok: true, headers: { get: () => 'image/png' }, text: async () => '{}', json: async () => ({}), blob: async () => new Blob([new Uint8Array(8)], { type: 'image/png' }), arrayBuffer: async () => new ArrayBuffer(8) };
  }) as unknown as typeof fetch;
  for (const way of ['log', 'info', 'warn', 'error', 'debug'] as const) console[way] = (...args: unknown[]) => { b.lines.push(args.map(String).join(' ')); };
}
