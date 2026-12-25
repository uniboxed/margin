// The copy's own checks of its pages (background/tabs.ts ensureCurrent, the install repair), the history buttons' requests
// and the themes' settings (background/handlers.ts), against a fake browser API (Safari's profile).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser } from './fake-browser.ts';
import type { State } from '../types/margin.d.ts';
import { elapse } from './support/wait.ts';

// The browser's side: tabs by id, each tab's zoom, what was asked and sent (Margin's messages: any), storage (stored JSON).
const fake = { zoom: {} as Record<number, number>, tabs: new Map<number, BrowserTab>(), nextId: 100, calls: { get: 0, contains: 0, create: [] as (string | undefined)[] }, messages: [] as Record<string, any>[], access: true, local: {} as Record<string, any>, current: new Set<number>(), injected: [] as { tabId: number, files: string[] }[], probes: 0, probeHangs: false, removed: [] as number[][], history: [] as [string, number][] };
const orderMoves: { id: number, index: number }[] = [];
const asTab = (t: BrowserTab) => ({ ...t });
globalThis.chrome = fakeBrowser({
  runtime: { getURL: (path) => `safari-web-extension://test/${path}`, getManifest: () => ({ content_scripts: [{ js: ['content/other.bundle.js'], world: 'MAIN' }, { js: ['content/content.bundle.js'] }] }) },
  permissions: { contains: async () => { fake.calls.contains++; return fake.access; }, onAdded: { addListener() {} }, onRemoved: { addListener() {} } },
  tabs: {
    sendMessage: async (tabId, message) => { fake.messages.push({ tabId, ...message }); },
    getZoom: async (id) => fake.zoom[id] ?? 1,
    get: async (id) => {
      fake.calls.get++;
      const tab = fake.tabs.get(id);
      if (!tab) throw new Error(`No tab with id: ${id}`);
      return asTab(tab);
    },
    query: async ({ active, windowId } = {}) => [...fake.tabs.values()].filter((t) => (active == null || t.active === active) && (windowId == null || t.windowId === windowId)).map(asTab),
    update: async (id) => {
      const tab = fake.tabs.get(id);
      if (!tab) throw new Error(`No tab with id: ${id}`);
      for (const t of fake.tabs.values()) if (t.windowId === tab.windowId) t.active = t.id === id;
      return asTab(tab);
    },
    move: async (id, { index }) => {
      const tab = fake.tabs.get(id as number)!;
      orderMoves.push({ id: id as number, index });
      const rest = [...fake.tabs.values()].filter((t) => t.windowId === tab.windowId && t.id !== id).sort((a, b) => a.index - b.index);
      rest.splice(index, 0, tab);
      rest.forEach((t, i) => { t.index = i; });
      return asTab(tab);
    },
    remove: async (ids) => {
      const list = ([] as number[]).concat(ids);
      fake.removed.push(list);
      for (const id of list) fake.tabs.delete(id);
    },
    goBack: async (id) => { fake.history.push(['back', id]); },
    goForward: async (id) => { fake.history.push(['forward', id]); },
    reload: async (id) => { fake.history.push(['reload', id]); },
    create: async ({ windowId, url, active }) => {
      const tab = { id: fake.nextId++, windowId, url, active: !!active, index: 99, title: '' } as BrowserTab; // Margin gives its window and address
      if (active) for (const t of fake.tabs.values()) if (t.windowId === windowId) t.active = false;
      fake.tabs.set(tab.id, tab);
      fake.calls.create.push(url);
      return asTab(tab);
    },
  },
  windows: { get: async (id) => ({ id, focused: true }), update: async () => ({}) },
  scripting: {
    executeScript: ({ target, func, files }) => {
      if (files) {
        fake.injected.push({ tabId: target.tabId, files });
        fake.current.add(target.tabId);
        return Promise.resolve([]);
      }
      // ensureCurrent's question: is Margin's current copy there? (Not the
      // wake's, which asks the copy there something else.)
      if (func?.name !== 'pageThere' && String(func).includes('Margin?.content')) {
        fake.probes++;
        if (fake.probeHangs) return new Promise(() => {});
        return elapse(2, 'the fake page\'s latency').then(() => [{ result: fake.current.has(target.tabId) }]);
      }
      return elapse(2, 'the fake page\'s latency').then(() => [{ result: true }]);
    },
  },
  storage: {
    local: {
      // (Asked by key or keys.)
      get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys as string]).filter((k) => k in fake.local).map((k) => [k, fake.local[k]])),
      set: async (items) => { Object.assign(fake.local, items); },
    },
  },
});

const { mutate, load } = await import('../extension/background/store.ts');
const M = await import('../extension/state/model.ts');
const { ensureCurrent, forgetCurrent, injectIntoOpenTabs } = await import('../extension/background/tabs.ts');

// Window 1: tabs 1 (in front) to 4; window 2: tab 5.
async function setup() {
  fake.tabs = new Map();
  fake.calls = { get: 0, contains: 0, create: [] };
  const tabs = [
    { id: 1, windowId: 1, url: 'https://p1.com/', active: true, index: 0 },
    { id: 2, windowId: 1, url: 'https://p2.com/', active: false, index: 1 },
    { id: 3, windowId: 1, url: 'https://w3.com/', active: false, index: 2 },
    { id: 4, windowId: 1, url: 'https://w4.com/', active: false, index: 3 },
    { id: 5, windowId: 2, url: 'https://w5.com/', active: true, index: 0 },
  ];
  for (const t of tabs) fake.tabs.set(t.id, { title: '', ...t });
  await mutate(() => M.defaultState());
}

test('ensureCurrent: a tab without the current copy gets it once; one that has it, nothing; once per run, again after it closes', async () => {
  await setup();
  fake.current = new Set([1]);
  fake.injected = [];
  fake.probes = 0;
  await ensureCurrent(1);
  assert.deepEqual(fake.injected, [], 'it has the current copy');
  await Promise.all([ensureCurrent(2), ensureCurrent(2)]); // two activations at once
  assert.deepEqual(fake.injected, [{ tabId: 2, files: ['content/content.bundle.js'] }], 'the sidebar\'s scripts (not the page-world one), once');
  const probes = fake.probes;
  await ensureCurrent(2);
  await ensureCurrent(1);
  assert.equal(fake.probes, probes, 'checked once per run');
  forgetCurrent(2); // closed
  fake.current.delete(2);
  await ensureCurrent(2);
  assert.equal(fake.injected.length, 2, 'checked again');
});

test('ensureCurrent: a page that doesn\'t answer (busy, asleep) isn\'t injected, and is checked again next time', async () => {
  await setup();
  fake.current = new Set();
  fake.injected = [];
  fake.probeHangs = true;
  await ensureCurrent(3);
  assert.deepEqual(fake.injected, []);
  fake.probeHangs = false;
  await ensureCurrent(3);
  assert.equal(fake.injected.length, 1, 'next time it answered: injected');
});

test('install repair: gives open pages this copy at once and never reinjects a current page', async () => {
  await setup();
  fake.tabs.set(6, { id: 6, windowId: 1, url: 'safari://startpage/', active: false, index: 6 });
  for (const id of fake.tabs.keys()) forgetCurrent(id);
  fake.current = new Set([1]);
  fake.injected = [];
  await injectIntoOpenTabs({ retry: false });
  assert.deepEqual(fake.injected.map((x) => x.tabId).sort(), [2, 3, 4, 5], 'not the current copy\'s page, not a browser page');
});
test('goBack, goForward, reload: the tab in front of the window (the app\'s nav buttons)', async () => {
  await setup();
  fake.history = [];
  const { handlers } = await import('../extension/background/handlers.ts');
  assert.equal(await handlers.goBack({ windowId: 1 }, {}), true);
  assert.equal(await handlers.goForward({ windowId: 2 }, {}), true);
  assert.equal(await handlers.reload({ tabId: 2 }, {}), true);
  assert.equal(await handlers.goBack({}, { tab: { id: 4, windowId: 1 } as BrowserTab }), true, 'a page\'s own window');
  assert.deepEqual(fake.history, [['back', 1], ['forward', 5], ['reload', 2], ['back', 1]]);
  assert.equal(await handlers.goBack({}, {}), false, 'no window, no tab');
  // Stop: the page's own (no extension call stops a load).
  assert.equal(await handlers.stop({ tabId: 2 }, {}), true);
  assert.equal(await handlers.stop({}, {}), false);
});

test('updateThemeSettings: a package theme\'s settings (built in, or imported), plain values only', async () => {
  await setup();
  const { handlers } = await import('../extension/background/handlers.ts');
  await handlers.updateThemeSettings({ themeId: 'neubrutalism', patch: { sidebarWidth: '300px', evil: { url: 'x' }, 'Bad Name': 1, long: 'x'.repeat(200) } });
  assert.deepEqual((await load()).settings.themes['neubrutalism'], { sidebarWidth: '300px' });
  await handlers.updateThemeSettings({ themeId: 'neubrutalism', patch: { dots: true } });
  assert.deepEqual((await load()).settings.themes['neubrutalism'], { sidebarWidth: '300px', dots: true }, 'merged');
  await handlers.updateThemeSettings({ themeId: 'nope', patch: { a: 1 } });
  assert.equal((await load()).settings.themes.nope, undefined, 'not a theme Margin has');
  fake.local.userThemes = [{ id: 'mine', name: 'Mine', version: '1.0.0' }];
  await handlers.updateThemeSettings({ themeId: 'mine', patch: { accent: '#ff0000' } });
  assert.deepEqual((await load()).settings.themes.mine, { accent: '#ff0000' }, 'an imported theme');
  delete fake.local.userThemes;
  await handlers.updateThemeSettings({ themeId: 'arcadia', patch: { sidebarWidth: 333 } });
  assert.equal((await load()).settings.themes.arcadia.sidebarWidth, 330, 'Arcadia\'s own, as before (snapped)');
});

test('userThemes: Margin.app\'s index of imported themes kept (ids checked, built-ins\' left out); updateSettings then takes a listed id', async () => {
  await setup();
  const { handlers } = await import('../extension/background/handlers.ts');
  await handlers.updateSettings({ patch: { theme: 'mine' } });
  assert.notEqual((await load()).settings.theme, 'mine', 'not listed yet: refused');
  assert.equal(await handlers.userThemes({ list: 'evil' } as unknown as Parameters<typeof handlers.userThemes>[0]), false); // not a list
  assert.equal(await handlers.userThemes({ list: [{ id: 'mine', name: 'Mine', version: '1.0.0', author: 'Me', bytes: 9, html: '<x>' }, { id: 'arcadia', name: 'Fake' }, { id: '../evil' }, null] }), true);
  assert.deepEqual(fake.local.userThemes, [{ id: 'mine', name: 'Mine', version: '1.0.0', author: 'Me' }], 'only the index\'s fields, never a package');
  await handlers.updateSettings({ patch: { theme: 'mine' } });
  assert.equal((await load()).settings.theme, 'mine');
  await handlers.userThemes({ list: [] });
  await handlers.updateSettings({ patch: { theme: 'mine' } });
  await handlers.updateSettings({ patch: { theme: 'arcadia' } });
  assert.equal((await load()).settings.theme, 'arcadia');
  delete fake.local.userThemes;
});
