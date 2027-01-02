// The quick window in the copy (background/quick.ts, docs/LINK-ROUTING.md "Where an outside link opens"): a link from
// another app while Margin isn't in front opens in a normal window of this browser's own at the rect Margin.app gives;
// its page is told it's a quick window's (its ⌘↩: Margin's bar over it has Open in, Margin.app's); a new tab its page opens
// becomes its page; Open in Margin moves its tab into the profile's main window as the new item's (no reload) and the
// quick window goes; the person closing it is said to the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuickWindows } from '../extension/background/quick.ts';
import { startQuickKeys } from '../extension/content/peek.ts';

type T = { id: number, windowId: number, url: string, title?: string };
function fake({ refuseRect = false, kept = [] as { quickId: string, url: string, title: string }[], tabsBefore = [] as T[] } = {}) {
  const tabs = new Map<number, T>(tabsBefore.map((t) => [t.id, { ...t }]));
  const stored = { list: kept };
  const windows = new Set<number>([90]);
  let nextTab = 500;
  let nextWin = 300;
  const calls: string[] = [];
  const pushes: [number, Record<string, unknown>][] = [];
  const told: [number, string | null][] = [];
  const adopted: [number, string][] = [];
  const q = createQuickWindows({
    async focusWindow(id) {
      calls.push(`focus ${id}`);
      return { left: 144, top: 52, width: 550, height: 450 };
    },
    async createWindow(p) {
      if (refuseRect && 'left' in p) throw new Error('no rect');
      calls.push(`window ${JSON.stringify(p)}`);
      const id = nextWin++;
      windows.add(id);
      const tab = { id: nextTab++, windowId: id, url: String(p.url) };
      tabs.set(tab.id, tab);
      return { id, tabs: [{ ...tab }] };
    },
    async removeWindow(id) { calls.push(`close window ${id}`); windows.delete(id); for (const t of [...tabs.values()]) if (t.windowId === id) tabs.delete(t.id); },
    async getTab(id) { const t = tabs.get(id); return t ? { ...t } : null; },
    async queryTabs({ windowId }) { return [...tabs.values()].filter((t) => t.windowId === windowId).map((t) => ({ ...t })); },
    async moveTab(id, { windowId }) { const t = tabs.get(id); if (!t) return null; t.windowId = windowId; calls.push(`move ${id} → ${windowId}`); return { ...t }; },
    async activateTab(id) { calls.push(`active ${id}`); },
    async removeTab(id) { calls.push(`close tab ${id}`); tabs.delete(id); },
    async adopt(tabId, itemId) { adopted.push([tabId, itemId]); return true; },
    push: (w, m) => { pushes.push([w, m]); return true; },
    tellPage: (t, id) => { told.push([t, id]); },
    allTabs: async () => [...tabs.values()].map((t) => ({ ...t })),
    isHosted: (w) => w === 90,
    store: { load: async () => stored.list, save: async (list) => { stored.list = list; } },
  });
  return { q, stored, tabs, windows, calls, pushes, told, adopted, addTab: (windowId: number, url: string) => { const t = { id: nextTab++, windowId, url }; tabs.set(t.id, t); return t; } };
}

const ASK = { quickId: 'quick-1', url: 'https://news.example/story', left: 103, top: 53, width: 1185, height: 819, title: 'Open in Work' };

test('a repeated outside link raises only the window still showing its exact page', async () => {
  const f = fake();
  await f.q.open(ASK);
  assert.deepEqual(await f.q.focus(ASK), { windowId: 300, bounds: { left: 144, top: 52, width: 550, height: 450 } });
  assert.equal(await f.q.focus({ ...ASK, url: ASK.url + '#other' }), null);
  f.tabs.get(500)!.url = 'https://news.example/elsewhere';
  assert.equal(await f.q.focus(ASK), null);
  f.tabs.delete(500);
  assert.equal(await f.q.focus(ASK), null);
  assert.deepEqual(f.calls.slice(1), ['focus 300']);
});

test('a quick window is a normal focused window at the rect asked, its page told', async () => {
  const f = fake();
  assert.deepEqual(await f.q.open(ASK), { windowId: 300, tabId: 500 });
  assert.deepEqual(f.stored.list, [{ quickId: 'quick-1', url: ASK.url, title: 'Open in Work', asked: ASK.url }], 'kept for a background started again');
  assert.deepEqual(await f.q.open(ASK), { windowId: 300, tabId: 500 }, 'asked again (the link went down under the first): the same window');
  assert.equal(f.calls.length, 1, 'never a second window');
  assert.deepEqual(f.calls, [`window ${JSON.stringify({ url: ASK.url, focused: true, type: 'normal', left: 103, top: 53, width: 1185, height: 819 })}`]);
  assert.deepEqual(f.told, [[500, 'quick-1']]);
  assert.equal(await f.q.quickOfTab(500), 'quick-1');
  assert.equal(await f.q.quickOfWindow(300), 'quick-1');
});

test('only a web address and a quick id are taken; a browser that refuses the rect makes it where it puts windows', async () => {
  const f = fake();
  assert.equal(await f.q.open({ ...ASK, url: 'file:///etc/hosts' }), null);
  assert.equal(await f.q.open({ ...ASK, url: 'javascript:alert(1)' }), null);
  assert.equal(await f.q.open({ ...ASK, quickId: 'peek-card' }), null);
  assert.deepEqual(f.calls, []);
  const g = fake({ refuseRect: true });
  assert.deepEqual(await g.q.open(ASK), { windowId: 300, tabId: 500 });
  assert.deepEqual(g.calls, [`window ${JSON.stringify({ url: ASK.url, focused: true })}`]);
});

test('Open in Margin moves its tab into the main window as the item, tagged and in front, the quick window gone', async () => {
  const f = fake();
  await f.q.open(ASK);
  f.calls.length = 0;
  assert.deepEqual(await f.q.promote({ fromItemId: 'quick:quick-1', toWindowId: 90, toItemId: 't-new' }), { ok: true, tabId: 500, moved: true });
  assert.deepEqual(f.calls, ['move 500 → 90', 'active 500'], 'moved, never loaded again; its window closed with its last tab');
  assert.deepEqual(f.adopted, [[500, 't-new']]);
  assert.deepEqual(f.told.at(-1), [500, null], 'not a quick window\'s page any more');
  assert.equal(await f.q.quickOfTab(500), null);
  assert.deepEqual(await f.q.promote({ fromItemId: 'quick:quick-1', toWindowId: 90, toItemId: 't-new' }), { ok: false }, 'once');
  assert.deepEqual(await f.q.promote({ fromItemId: 'peek-card', toWindowId: 90, toItemId: 't-x' }), { ok: false });
});

test('a quick window the browser keeps open with no tab is closed after the move', async () => {
  const f = fake();
  await f.q.open(ASK);
  f.addTab(300, 'about:blank');
  await f.q.promote({ fromItemId: 'quick:quick-1', toWindowId: 90, toItemId: 't-new' });
  assert.ok(f.calls.includes('close window 300'));
});

test('a new tab its page opens is its page now, the one before closed and its address said', async () => {
  const f = fake();
  await f.q.open(ASK);
  const t = f.addTab(300, 'https://news.example/next');
  assert.equal(await f.q.tabCreated({ ...t, title: 'Next' }), true);
  assert.equal(await f.q.quickOfTab(t.id), 'quick-1');
  assert.ok(f.calls.includes('close tab 500'));
  assert.deepEqual(f.pushes.at(-1), [300, { type: 'quickPage', quickId: 'quick-1', url: 'https://news.example/next', title: 'Next' }]);
  assert.equal(await f.q.tabCreated({ id: 999, windowId: 90, url: 'https://x.example/' }), false, 'another window\'s');
});

test('its page\'s address and title said as they change; its close said once and forgotten', async () => {
  const f = fake();
  await f.q.open(ASK);
  assert.equal(await f.q.tabUpdated(500, { title: 'Story' }, { id: 500, windowId: 300, url: ASK.url, title: 'Story' }), true);
  assert.deepEqual(f.pushes.at(-1), [300, { type: 'quickPage', quickId: 'quick-1', url: ASK.url, title: 'Story' }]);
  const tab = { id: 500, windowId: 300, url: ASK.url };
  await f.q.tabUpdated(500, { status: 'complete' }, tab);
  assert.equal(f.pushes.at(-1)?.[1].loaded, true);
  for (const other of [{ ...tab, incognito: true }, { ...tab, windowId: 90 }]) {
    await f.q.tabUpdated(500, { status: 'complete' }, other);
    assert.equal(f.pushes.at(-1)?.[1].loaded, undefined);
  }
  assert.equal(await f.q.tabUpdated(77, { title: 'x' }, { id: 77, windowId: 90 }), false);
  assert.equal(await f.q.windowRemoved(300), true);
  assert.deepEqual(f.pushes.at(-1), [300, { type: 'quickClosed', quickId: 'quick-1' }]);
  assert.equal(await f.q.windowRemoved(300), false);
  assert.deepEqual(await f.q.close({ quickId: 'quick-1' }), { closed: false });
});

test('the app closes a quick window whose page it opened elsewhere', async () => {
  const f = fake();
  await f.q.open(ASK);
  assert.deepEqual(await f.q.close({ quickId: 'quick-1' }), { closed: true });
  assert.ok(f.calls.includes('close window 300'));
  assert.equal(await f.q.quickOfWindow(300), null);
});

test('⌘↩ in a quick window\'s page is Open in Margin, never in a field, never what the page took', () => {
  const listeners: ((e: any) => void)[] = [];
  const win = { addEventListener: (_: string, fn: (e: any) => void) => { listeners.push(fn); }, removeEventListener: (_: string, fn: (e: any) => void) => { listeners.splice(listeners.indexOf(fn), 1); } };
  let sent = 0;
  let focused: any = { localName: 'body' };
  const keys = startQuickKeys({ win, active: () => focused, send: () => { sent++; } });
  const key = (k: string, mods: Record<string, unknown> = {}) => { const e: any = { isTrusted: true, key: k, metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, defaultPrevented: false, target: { localName: 'div' }, ...mods, preventDefault() { e.defaultPrevented = true; } }; for (const l of [...listeners]) l(e); return e; };
  key('Enter');
  assert.equal(sent, 0, 'not a quick window: nothing listens');
  keys.set(true);
  key('Enter', { defaultPrevented: true });
  key('Enter', { target: { localName: 'textarea' } });
  key('Enter', { metaKey: false });
  key('Escape', { metaKey: false });
  focused = { localName: 'input' };
  key('Enter');
  assert.equal(sent, 0);
  focused = { localName: 'body' };
  assert.equal(key('Enter').defaultPrevented, true);
  assert.equal(sent, 1);
  keys.set(false);
  key('Enter');
  assert.equal(sent, 1);
});

test('after the background starts again (new ids), a kept quick window is found by its page alone in its window', async () => {
  const kept = [{ quickId: 'quick-4', url: 'https://news.example/story', title: 'Open in Work' }];
  const f = fake({ kept, tabsBefore: [
    { id: 7, windowId: 70, url: 'https://news.example/story' }, // (the quick window, its new ids)
    { id: 8, windowId: 90, url: 'https://news.example/story' }, // (the same page in a window Margin hosts: never it)
  ] });
  assert.equal(await f.q.quickOfTab(7), 'quick-4');
  assert.equal(await f.q.quickOfTab(8), null);
  assert.deepEqual(f.told, [[7, 'quick-4']], 'its page told again');
  assert.deepEqual(await f.q.promote({ fromItemId: 'quick:quick-4', toWindowId: 90, toItemId: 't-new' }), { ok: true, tabId: 7, moved: true });
});

test('a kept page found twice, or in a window of several tabs, is never guessed', async () => {
  const kept = [{ quickId: 'quick-4', url: 'https://news.example/story', title: 'Open in Work' }];
  const twice = fake({ kept, tabsBefore: [{ id: 7, windowId: 70, url: 'https://news.example/story' }, { id: 9, windowId: 71, url: 'https://news.example/story' }] });
  assert.equal(await twice.q.quickOfTab(7), null);
  const crowded = fake({ kept, tabsBefore: [{ id: 7, windowId: 70, url: 'https://news.example/story' }, { id: 9, windowId: 70, url: 'https://other.example/' }] });
  assert.equal(await crowded.q.quickOfTab(7), null);
  assert.deepEqual(crowded.stored.list, [], 'forgotten');
});

test('a page that was told it is a quick window\'s claims it once this copy has none for that id', async () => {
  const f = fake();
  assert.equal(await f.q.claim('quick-3', { id: 40, windowId: 41, url: 'https://news.example/x' }), 'quick-3');
  assert.equal(await f.q.quickOfTab(40), 'quick-3');
  assert.equal(await f.q.claim('quick-3', { id: 42, windowId: 43, url: 'https://news.example/y' }), null, 'another tab: not its page');
  assert.equal(await f.q.claim('quick-9', { id: 44, windowId: 90, url: 'https://news.example/z' }), null, 'never a window Margin hosts');
  assert.equal(await f.q.claim('peek-card', { id: 45, windowId: 46 }), null);
});

test('asked again after the background started under the first ask: the window it made found again, never a second', async () => {
  const kept = [{ quickId: 'quick-1', url: ASK.url, title: 'Open in Work', asked: ASK.url }];
  const f = fake({ kept, tabsBefore: [{ id: 7, windowId: 70, url: ASK.url }] });
  assert.deepEqual(await f.q.open(ASK), { windowId: 70, tabId: 7 });
  assert.deepEqual(f.calls, []);
  assert.deepEqual(await f.q.open({ ...ASK, url: 'https://news.example/other' }), { windowId: 300, tabId: 500 }, 'the id for another page: a new one');
});

test('its page asking as it starts, before the browser answers the make, is told it is the quick window\'s', async () => {
  const f = fake();
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const q = createQuickWindows({
    createWindow: async (p) => { await gate; return { id: 300, tabs: [{ id: 500, windowId: 300, url: String(p.url) }] }; },
    removeWindow: async () => {}, getTab: async () => null, queryTabs: async () => [], activateTab: async () => {}, removeTab: async () => {},
    adopt: async () => true, push: () => true, tellPage: () => {}
  });
  const made = q.open(ASK);
  const asked = q.quickOfTab(500);
  release();
  assert.equal(await asked, 'quick-1');
  assert.deepEqual(await made, { windowId: 300, tabId: 500 });
  void f;
});
