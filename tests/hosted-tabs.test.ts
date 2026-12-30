// Margin.app hosting Safari in its page area (background/hosted.ts): hostShow and hostClose, the copy's side of the
// app's library items, against a stand-in for the tabs API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createTabHistories } from '../extension/background/tab-history.ts';
import { BLANK_MS, CARD_ITEM, createHostedTabs, SLOW_SHOW_MS } from '../extension/background/hosted.ts';
import { switchLogTo } from '../extension/background/switch-log.ts';
import { elapse, until } from './support/wait.ts';

const NEW_TAB = 'safari-web-extension://abc/newtab/newtab.html';
type T = { id: number, windowId: number, url: string, active: boolean };
function fakeTabs(list: T[]) {
  const tabs = new Map(list.map((t) => [t.id, { ...t }]));
  let next = 100;
  const calls: string[] = [];
  const front = (id: number) => { const t = tabs.get(id)!; for (const o of tabs.values()) if (o.windowId === t.windowId) o.active = o.id === id; };
  const api = {
    async get(id: number) { const t = tabs.get(id); if (!t) throw new Error(`No tab with id: ${id}`); return { ...t }; },
    async query({ windowId }: { windowId?: number }) { return [...tabs.values()].filter((t) => windowId == null || t.windowId === windowId).map((t) => ({ ...t })); },
    async create({ windowId, url, active }: { windowId: number, url: string, active: boolean }) {
      const t = { id: next++, windowId, url, active: false };
      tabs.set(t.id, t);
      if (active) front(t.id);
      calls.push(`create ${windowId} ${url}`);
      return { ...t };
    },
    async update(id: number, { url, active }: { url?: string, active?: boolean }) {
      const t = tabs.get(id);
      if (!t) throw new Error(`No tab with id: ${id}`);
      if (url) t.url = url;
      if (active) front(id);
      calls.push(`update ${id}${url ? ` ${url}` : ''}${active ? ' active' : ''}`);
      return { ...t };
    },
    async remove(id: number) { tabs.delete(id); calls.push(`remove ${id}`); },
  };
  return { api, tabs, calls };
}

// (A new tab at the address, not the new-tab page sent there: Safari keeps the keys in the empty window's address
// field, and its toolbar down over the page in full screen while they are; 2026-11-20.)
test('hostShow: a window Margin made: a new tab at the item\'s address, in front and tagged, its lone new-tab page closed after it', async () => {
  for (const blank of [NEW_TAB, 'about:blank', '']) {
    const f = fakeTabs([{ id: 1, windowId: 9, url: blank, active: true }]);
    const h = createHostedTabs(() => f.api);
    assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: true }, blank);
    assert.deepEqual(f.calls, ['create 9 https://a.example/', 'remove 1'], 'made first: the window never without a tab');
    assert.deepEqual([...f.tabs.values()], [{ id: 100, windowId: 9, url: 'https://a.example/', active: true }]);
    assert.equal(h.tags().get('t-aaaa'), 100);
  }
});

// (A window Margin asked for at the item's page (`newWindow { url }`: a profile's main window, never Safari's start page
// first, which showed for a frame as the app opened its hole, 2026-12-10): its one tab is the item's, whatever its
// address reads while it loads; asked for another item meanwhile: replaced, as a blank one is.)
test('hostShow: a window made at the item\'s page: its one tab taken, nothing made or closed; another item\'s: replaced', async () => {
  for (const now of ['https://a.example/', '', 'about:blank']) {
    const f = fakeTabs([{ id: 1, windowId: 9, url: now, active: true }]);
    const h = createHostedTabs(() => f.api);
    h.madeAtPage(9, 'https://a.example/');
    assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 1, created: true }, now);
    assert.deepEqual(f.calls, [], `nothing made, closed or switched (${now})`);
    assert.equal(h.tags().get('t-aaaa'), 1);
  }
  const f = fakeTabs([{ id: 1, windowId: 9, url: 'https://a.example/', active: true }]);
  const h = createHostedTabs(() => f.api);
  h.madeAtPage(9, 'https://a.example/');
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }), { tabId: 100, created: true });
  assert.deepEqual(f.calls, ['create 9 https://b.example/', 'remove 1'], 'made first, the page it was made at closed after');
  // (Forgotten at its first show: a window not made at a page keeps a tab of the person's.)
  const g = fakeTabs([{ id: 1, windowId: 9, url: 'https://a.example/', active: true }]);
  const k = createHostedTabs(() => g.api);
  k.madeAtPage(9, 'https://a.example/');
  await k.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  await k.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
  assert.deepEqual(g.calls, ['create 9 https://b.example/'], 'the second item a tab of its own; the first\'s kept');
});

test('hostShow: a window Margin made: a blank item keeps its new-tab page (blank either way); a tab Safari won\'t make: the page sent there', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => f.api);
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'about:blank' }), { tabId: 1, created: true });
  assert.deepEqual(f.calls, ['update 1 about:blank active']);
  const g = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  g.api.create = async () => { throw new Error('refused'); };
  const k = createHostedTabs(() => g.api);
  assert.deepEqual(await k.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 1, created: true });
  assert.deepEqual(g.calls, ['update 1 https://a.example/ active']);
  // Its new-tab page not closed (Safari's refusal): the item still shown, in the tab made.
  const r = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  r.api.remove = async () => { throw new Error('refused'); };
  assert.deepEqual(await createHostedTabs(() => r.api).show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: true });
});

test('hostShow: a second item: a new tab; the first again: its own tab brought to the front, nothing made', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => f.api);
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100, the new-tab page closed)
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }), { tabId: 101, created: true });
  assert.equal(f.tabs.get(101)!.active, true);
  f.calls.length = 0;
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false });
  assert.deepEqual(f.calls, ['update 100 active'], 'a tab switch only');
  assert.equal(f.tabs.get(100)!.active, true);
  assert.equal(f.tabs.get(101)!.active, false);
});

test('hostShow: an item\'s tab gone or in another window: found by its address, else made again', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: 'https://keep.example/', active: true }, { id: 2, windowId: 9, url: 'https://a.example/', active: false }]);
  const h = createHostedTabs(() => f.api);
  // A copy that restarted: no tag, its tab found by its address (not the other one's).
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example' }), { tabId: 2, created: false });
  await f.api.remove(2);
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: true }, 'closed in Safari meanwhile: made again');
  // Shown for another window (another profile's): never the other window's tab.
  assert.deepEqual((await h.show({ windowId: 7, itemId: 't-aaaa', url: 'https://a.example/' })).created, true);
});

// Several hosted windows per profile (docs/PEEK-SPLIT.md Â§1: a split's panes, the preview card): an item's tab in another of
// the app's windows is moved where it's shown (its page kept), never made again.
function withMove(f: ReturnType<typeof fakeTabs>) {
  return {
    ...f.api,
    async move(id: number, { windowId, index }: { windowId: number, index: number }) {
      const t = f.tabs.get(id);
      if (!t) throw new Error(`No tab with id: ${id}`);
      t.windowId = windowId;
      t.active = false;
      f.calls.push(`move ${id} ${windowId} ${index}`);
      return { ...t };
    },
  };
}

test('hostShow: an item\'s tab in another of the app\'s windows is moved there (its page kept), then brought to the front', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 2, windowId: 7, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100 in window 9)
  await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }); // (tab 101, window 9 has two)
  await h.show({ windowId: 7, itemId: 't-cccc', url: 'https://c.example/' }); // (window 7 is the app's too now)
  f.calls.length = 0;
  assert.deepEqual(await h.show({ windowId: 7, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false, moved: true });
  assert.deepEqual(f.calls, ['move 100 7 -1', 'update 100 active'], 'moved, not made again or navigated');
  assert.equal(f.tabs.get(100)!.windowId, 7);
  assert.equal(f.tabs.get(100)!.active, true);
  assert.equal(f.tabs.get(100)!.url, 'https://a.example/', 'its page kept');
  assert.equal(h.tags().get('t-aaaa'), 100);
  // Shown where it is now: a tab switch only.
  f.calls.length = 0;
  assert.deepEqual(await h.show({ windowId: 7, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false });
  assert.deepEqual(f.calls, ['update 100 active']);
});

test('hostShow: a tab alone in its window gets a blank one left behind before it moves (the window stays); one in a window the app never showed in stays', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 2, windowId: 7, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100, alone in window 9)
  await h.show({ windowId: 7, itemId: 't-cccc', url: 'https://c.example/' });
  f.calls.length = 0;
  assert.deepEqual(await h.show({ windowId: 7, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false, moved: true });
  assert.deepEqual(f.calls, ['create 9 about:blank', 'move 100 7 -1', 'update 100 active']);
  assert.equal([...f.tabs.values()].filter((t) => t.windowId === 9).length, 1, 'window 9 keeps a tab');
  // Its tab dragged by the person into a window of their own (one the app never showed an item in): never taken back
  // from it; a new tab for it where it's shown.
  const g = fakeTabs([{ id: 5, windowId: 3, url: 'https://keep.example/', active: true }, { id: 6, windowId: 4, url: NEW_TAB, active: true }]);
  const k = createHostedTabs(() => withMove(g));
  await k.show({ windowId: 4, itemId: 't-dddd', url: 'https://d.example/' }); // (tab 100 in window 4)
  g.tabs.get(100)!.windowId = 3;
  g.calls.length = 0;
  assert.deepEqual(await k.show({ windowId: 4, itemId: 't-dddd', url: 'https://d.example/' }), { tabId: 101, created: true });
  assert.equal(g.calls.some((c) => c.startsWith('move')), false, 'the person\'s window keeps its tab');
  assert.equal(g.tabs.get(100)!.windowId, 3);
});

test('hostShow: refuses what isn\'t a window, an item or a page address', async () => {
  const f = fakeTabs([]);
  const h = createHostedTabs(() => f.api);
  await assert.rejects(h.show({ itemId: 't-a', url: 'https://a.example/' }), /no window/);
  await assert.rejects(h.show({ windowId: 1, itemId: 'bad id!', url: 'https://a.example/' }), /no item/);
  await assert.rejects(h.show({ windowId: 1, itemId: 't-a', url: 'javascript:alert(1)' }), /not an address/);
  await assert.rejects(h.show({ windowId: 1, itemId: 't-a', url: 'file:///etc/passwd' }), /not an address/);
  assert.deepEqual(f.calls, []);
});

test('hostClose: the item\'s tab closed and forgotten; one with no tab: nothing', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => f.api);
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  assert.deepEqual(await h.close({ itemId: 't-aaaa' }), { closed: true });
  assert.equal(f.tabs.has(1), false);
  assert.equal(h.tags().has('t-aaaa'), false);
  assert.deepEqual(await h.close({ itemId: 't-aaaa' }), { closed: false });
  await assert.rejects(h.close({}), /no item/);
});

test('hostShow and hostClose are requests the app may make', async () => {
  const { APP_REQUESTS } = await import('../extension/background/link.ts');
  for (const type of ['hostShow', 'hostClose']) assert.ok(APP_REQUESTS.has(type), type);
});

test('chat excerpts require an active, tagged, non-private tab and reject a page change during the read', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => f.api);
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://one.example/' });
  const tab = f.tabs.get(100)!;
  let reads = 0;
  const read = async () => { reads++; return 'x'.repeat(2000); };
  assert.equal(await h.chatText('t-elsewhere', read), null);
  tab.active = false;
  assert.equal(await h.chatText('t-aaaa', read), null);
  tab.active = true;
  Object.assign(tab, { incognito: true });
  assert.equal(await h.chatText('t-aaaa', read), null);
  assert.equal(reads, 0);
  Object.assign(tab, { incognito: false });
  assert.equal((await h.chatText('t-aaaa', read))?.length, 1800);
  assert.equal(await h.chatText('t-aaaa', async () => { tab.url = 'https://two.example/'; return 'late'; }), null);
});

test('hostPicture: the item\'s page while its tab is in front, made smaller; nothing for a tab behind, another window, or no capture', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const shots: number[] = [];
  const shrunk: [number, number][] = [];
  const api = { ...f.api, async captureVisibleTab(windowId: number) { shots.push(windowId); return 'data:image/jpeg;base64,QUJD'; } };
  const h = createHostedTabs(() => api, async (d, width, quality) => { shrunk.push([width, quality]); return `${d}small`; });
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  assert.deepEqual(await h.picture({ windowId: 9, itemId: 't-aaaa' }), { data: 'data:image/jpeg;base64,QUJDsmall' });
  assert.deepEqual(shots, [9]);
  assert.deepEqual(shrunk, [[1600, 0.6]]);
  // `whole`: the screen cover's, at the size Safari draws it (never made smaller), its own quality.
  const qualities: number[] = [];
  const whole = createHostedTabs(() => ({ ...f.api, async captureVisibleTab(_w: number, o: { quality: number }) { qualities.push(o.quality); return 'data:image/jpeg;base64,QUJD'; } }), async () => { throw new Error('not made smaller'); });
  await whole.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  assert.deepEqual(await whole.picture({ windowId: 9, itemId: 't-aaaa', whole: true }), { data: 'data:image/jpeg;base64,QUJD' });
  assert.deepEqual(qualities, [80]);
  // `whole` with no item named (the screen cover's, by its window alone: a split's pane while it's restored): that
  // window's own picture, whatever it shows in front, even one this copy has no record of (its background started
  // again); none for a window with no tab or a private one; an item-less ask otherwise refused as before.
  assert.deepEqual(await whole.picture({ windowId: 9, whole: true }), { data: 'data:image/jpeg;base64,QUJD' });
  const restarted = createHostedTabs(() => ({ ...f.api, async captureVisibleTab(_w: number, o: { quality: number }) { qualities.push(o.quality); return 'data:image/jpeg;base64,QUJD'; } }));
  assert.deepEqual(await restarted.picture({ windowId: 9, whole: true }), { data: 'data:image/jpeg;base64,QUJD' }, 'a window this copy has no record of');
  assert.deepEqual(await whole.picture({ windowId: 7, whole: true }), { data: null, why: 'no such window' });
  const secret = fakeTabs([{ id: 5, windowId: 4, url: 'https://a.example/', active: true, incognito: true } as T]);
  const privately = createHostedTabs(() => ({ ...secret.api, async captureVisibleTab() { throw new Error('never asked'); } }));
  assert.deepEqual(await privately.picture({ windowId: 4, whole: true }), { data: null, why: 'a private window' });
  assert.deepEqual(qualities, [80, 80, 80]);
  await assert.rejects(whole.picture({ windowId: 9 }), /no item/);
  await assert.rejects(whole.picture({ windowId: 9, whole: true, screenshot: true }), /no item/);
  // Another item in front: the first one's picture would be of it.
  await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
  assert.deepEqual(await h.picture({ windowId: 9, itemId: 't-aaaa' }), { data: null });
  assert.deepEqual(await h.picture({ windowId: 8, itemId: 't-bbbb' }), { data: null }, 'not in that window');
  assert.deepEqual(await h.picture({ windowId: 9, itemId: 't-none' }), { data: null }, 'an item with no tab');
  assert.equal(shots.length, 1);
  await assert.rejects(h.picture({ windowId: 'x', itemId: 't-bbbb' }));
  await assert.rejects(h.picture({ windowId: 9, itemId: 'no spaces' }));
  // No capture in this browser, a refused one, or not a picture: none. A shrink that fails: the capture as it was.
  assert.deepEqual(await createHostedTabs(() => f.api).picture({ windowId: 9, itemId: 't-bbbb' }), { data: null });
  const refusing = createHostedTabs(() => ({ ...f.api, async captureVisibleTab() { throw new Error('no permission'); } }));
  await refusing.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
  assert.deepEqual(await refusing.picture({ windowId: 9, itemId: 't-bbbb' }), { data: null });
  // Chrome's and Edge's own refusals (their pages no extension may capture, reached in the item's tab after it was
  // shown at its address): none, said by nothing (the card alone).
  for (const [page, why] of [
    ['chrome://settings/', 'Cannot access contents of url "chrome://settings/". Extension manifest must request permission to access this host.'],
    ['https://chromewebstore.google.com/', 'The extensions gallery cannot be scripted.'],
    ['https://b.example/doc.pdf', 'Cannot access contents of the page. Extension manifest must request permission to access the respective host.'],
  ]) {
    const refused = createHostedTabs(() => ({ ...f.api, async captureVisibleTab() { throw new Error(why); } }));
    await refused.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
    assert.deepEqual(await refused.picture({ windowId: 9, itemId: 't-bbbb' }), { data: null }, page);
  }
  const odd = createHostedTabs(() => ({ ...f.api, async captureVisibleTab() { return 'javascript:alert(1)'; } }));
  await odd.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
  assert.deepEqual(await odd.picture({ windowId: 9, itemId: 't-bbbb' }), { data: null });
  const failing = createHostedTabs(() => api, async () => { throw new Error('no canvas'); });
  await failing.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
  assert.deepEqual(await failing.picture({ windowId: 9, itemId: 't-bbbb' }), { data: 'data:image/jpeg;base64,QUJD' });
});

// (A split's pane window made AROUND its item's tab, open in another of the app's windows: no blank first page, whose
// address field keeps Safari's full-screen toolbar down over the pane: the real screen, 2026-11-21.)
test('windowAround: a pane\'s window made with its item\'s tab in it (full screen asked), a blank left behind in a window it would empty; no tab or the browser refuses: null', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100, alone in window 9 once the new-tab page goes)
  f.calls.length = 0;
  const made: { tabId: number, focused: boolean, state?: string }[] = [];
  const create = async (p: { tabId: number, focused: boolean, state?: string }) => { made.push(p); const t = f.tabs.get(p.tabId)!; t.windowId = 50; return { id: 50 }; };
  assert.deepEqual(await h.windowAround('t-aaaa', create, true), { id: 50 });
  assert.deepEqual(made, [{ tabId: 100, focused: true, state: 'fullscreen' }], 'made around the tab, full screen asked at once');
  assert.deepEqual(f.calls, ['create 9 about:blank'], 'window 9 kept with a blank tab, nothing else made or navigated');
  assert.equal(f.tabs.get(100)!.url, 'https://a.example/', 'its page kept');
  // Shown there next: a tab switch, never a move or a new tab.
  f.calls.length = 0;
  assert.deepEqual(await h.show({ windowId: 50, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false });
  // Full screen refused at creation: made again without it.
  const g = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const k = createHostedTabs(() => withMove(g));
  await k.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
  await k.show({ windowId: 9, itemId: 't-cccc', url: 'https://c.example/' });
  const asked: unknown[] = [];
  assert.deepEqual(await k.windowAround('t-bbbb', async (p) => { asked.push(p); if (p.state) throw new Error('no full screen'); return { id: 51 }; }, true), { id: 51 });
  assert.equal(asked.length, 2);
  // No such tab, or the browser won't make it: null (the caller opens the window as before).
  assert.equal(await k.windowAround('t-zzzz', async () => ({ id: 52 }), false), null);
  assert.equal(await k.windowAround('t-cccc', async () => null, false), null);
});

// The windows the app hosts (docs/HOSTED-WINDOWS-CHROMIUM.md Â§3.2: Chromium's "Margin full screen" leaves them alone).
test('isHosted: a window made for the app, one an item or the card was shown in; none once it closes', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 2, windowId: 5, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => f.api);
  assert.equal(h.isHosted(9), false);
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  assert.equal(h.isHosted(9), true, 'an item shown there');
  h.madeForApp(4);
  assert.equal(h.isHosted(4), true, 'made for the app, nothing shown yet');
  await h.show({ windowId: 5, itemId: 'peek-card', url: 'https://c.example/', role: 'card' });
  assert.equal(h.isHosted(5), true, 'the card\'s');
  assert.equal(h.isHosted(6), false, 'any other window: the person\'s');
  for (const id of [9, 4, 5]) h.windowRemoved(id);
  assert.deepEqual([9, 4, 5].map((id) => h.isHosted(id)), [false, false, false]);
});

// (Development diagnostics, 2026-11-25: a show from an app to a Safari tab took 150-310 ms with Safari in the
// background, 33-60 ms with it in front. A slow show says in Margin.app's log how long each of its Safari calls took.)
test('hostShow: a slow show says each Safari call\'s time in the app\'s log; a quick one says nothing', async () => {
  const lines: string[] = [];
  switchLogTo((l) => lines.push(l));
  try {
    const f = fakeTabs([{ id: 1, windowId: 9, url: 'https://a.example/', active: false }, { id: 2, windowId: 9, url: 'https://b.example/', active: true }]);
    const h = createHostedTabs(() => f.api);
    await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
    assert.deepEqual(lines, [], 'a quick show: nothing said');
    const update = f.api.update;
    f.api.update = async (id, props) => { await elapse(SLOW_SHOW_MS + 20, 'the fake Safari\'s slow show (its latency)'); return update(id, props); };
    await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
    assert.equal(lines.length, 1, `${lines}`);
    // (The update's own time, at least the slow mark: a timer may fire a millisecond before its delay, 2026-12-02 CI.)
    assert.ok(Number(/update (\d+)\b/.exec(lines[0])?.[1] ?? 0) >= SLOW_SHOW_MS, lines[0]);
    assert.ok(Number(/took (\d+)/.exec(lines[0])![1]) >= SLOW_SHOW_MS, lines[0]);
  } finally {
    switchLogTo(null);
  }
});

// Every Safari call a show makes, reads too (each one Safari's round trip, slower with Safari behind Margin: issue #43).
function counting<A extends ReturnType<typeof fakeTabs>['api']>(api: A, reads: string[]): A {
  return {
    ...api,
    async get(id: number) { reads.push(`get ${id}`); return api.get(id); },
    async query(q: { windowId?: number }) { reads.push(`query ${q.windowId}`); return api.query(q); },
  };
}

test('hostShow, issue #43: an item shown again in the window this copy last showed it in (a split\'s pane, main, switched back to): one Safari call, its tab brought to the front', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const reads: string[] = [];
  const h = createHostedTabs(() => counting(withMove(f), reads));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }); // (tab 101, in front)
  f.calls.length = 0;
  reads.length = 0;
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false });
  assert.deepEqual([...reads, ...f.calls], ['update 100 active'], 'no read first: the switch itself, Safari\'s answer says where the tab is');
  assert.equal(f.tabs.get(100)!.active, true);
  assert.equal(f.tabs.get(101)!.active, false);
  // And back, the same.
  f.calls.length = 0;
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }), { tabId: 101, created: false });
  assert.deepEqual([...reads, ...f.calls], ['update 101 active']);
  // A show cancelled before it starts makes no call, as before.
  f.calls.length = 0;
  await assert.rejects(h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }, () => true), /overtaken/);
  assert.deepEqual([...reads, ...f.calls], []);
});

test('hostShow, issue #43: the tab not where this copy left it (moved without its word), or gone: found as before from Safari\'s answer, never shown in the wrong window', async () => {
  // Moved to another of the app's windows, no event heard: the switch's answer has it there, so it's read and moved here.
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 2, windowId: 7, url: NEW_TAB, active: true }]);
  const reads: string[] = [];
  const h = createHostedTabs(() => counting(withMove(f), reads));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100 in 9)
  await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }); // (tab 101 in 9)
  await h.show({ windowId: 7, itemId: 't-cccc', url: 'https://c.example/' }); // (tab 102 in 7)
  f.tabs.get(100)!.windowId = 7;
  f.tabs.get(100)!.active = false;
  f.calls.length = 0;
  reads.length = 0;
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false, moved: true });
  assert.equal(f.tabs.get(100)!.windowId, 9);
  assert.equal(f.tabs.get(100)!.active, true);
  // (The switch tried where it was left answered with window 7: not taken there.)
  assert.deepEqual(f.calls, ['update 100 active', 'move 100 9 -1', 'update 100 active']);
  assert.deepEqual(reads, ['get 100', 'query 7', 'query 9'], 'one read of its tag, then the window it leaves (a blank kept there) and the one it came into (its lone blank page)');
  // Closed outside Margin: the switch refused, then found as before (its address, else made).
  await f.api.remove(101);
  f.calls.length = 0;
  reads.length = 0;
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }), { tabId: 103, created: true });
  assert.deepEqual(reads, ['get 101', 'query 9']);
  assert.equal(h.tags().get('t-bbbb'), 103);
});

test('hostShow, issue #43: a tab moved by Safari (tabs.onAttached) is remembered where it is now; a closed window and a closed item forget theirs; its own tab in front already: no switch', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 2, windowId: 7, url: NEW_TAB, active: true }]);
  const reads: string[] = [];
  const h = createHostedTabs(() => counting(withMove(f), reads));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100 in 9)
  await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }); // (tab 101 in 9)
  await h.show({ windowId: 7, itemId: 't-cccc', url: 'https://c.example/' }); // (tab 102 in 7)
  f.tabs.get(100)!.windowId = 7;
  h.tabAttached(100, 7);
  f.calls.length = 0;
  reads.length = 0;
  assert.deepEqual(await h.show({ windowId: 7, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false });
  assert.deepEqual([...reads, ...f.calls], ['update 100 active']);
  // Its window closed: nothing remembered there (read again next time).
  h.windowRemoved(7);
  f.calls.length = 0;
  await h.show({ windowId: 7, itemId: 't-aaaa', url: 'https://a.example/' });
  assert.deepEqual(reads, ['get 100'], 'read, and in front there already: no switch');
  assert.deepEqual(f.calls, []);
  // Closed from Margin's sidebar: its tag and where it was both gone; shown again: found by its address in its window.
  await h.close({ itemId: 't-bbbb' });
  f.calls.length = 0;
  reads.length = 0;
  await f.api.create({ windowId: 9, url: 'https://b.example/', active: false }); // (the same address open there)
  f.calls.length = 0;
  const again = await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
  assert.deepEqual(reads, ['query 9']);
  assert.deepEqual(f.calls, [`update ${again.tabId} active`]);
});

test('hostWindows, issue #124: every window of the profile and its tabs\' addresses, for Margin.app to find its windows by after Safari gave them new ids; nothing kept, nothing changed', async () => {
  const f = fakeTabs([
    { id: 1, windowId: 505, url: 'https://a.example/one', active: true },
    { id: 2, windowId: 505, url: 'about:blank', active: false },
    { id: 3, windowId: 508, url: 'https://b.example/', active: true },
    { id: 4, windowId: 600, url: '', active: true },
  ]);
  const h = createHostedTabs(() => f.api);
  assert.deepEqual(await h.windows(), { windows: [
    { windowId: 505, urls: ['https://a.example/one', 'about:blank'] },
    { windowId: 508, urls: ['https://b.example/'] },
    { windowId: 600, urls: [] },
  ] });
  assert.deepEqual(f.calls, [], 'nothing asked of Safari but the list');
  assert.deepEqual([...h.tags()], [], 'nothing tagged');
  // Long addresses cut, and the list capped (a profile with very many windows or tabs).
  const many = fakeTabs([
    ...Array.from({ length: 60 }, (_, i) => ({ id: 100 + i, windowId: 1000 + i, url: `https://w${i}.example/`, active: true })),
    ...Array.from({ length: 250 }, (_, i) => ({ id: 1000 + i, windowId: 1000, url: `https://t${i}.example/${'x'.repeat(i === 0 ? 3000 : 0)}`, active: false })),
  ]);
  const listed = (await createHostedTabs(() => many.api).windows()).windows;
  assert.equal(listed.length, 50, 'at most 50 windows');
  assert.equal(listed.find((w) => w.windowId === 1000)!.urls.length, 200, 'at most 200 addresses a window');
  assert.ok(listed.every((w) => w.urls.every((u) => u.length <= 2048)), 'each cut at 2048 characters');
});

// (Its tags, windows and pins are memory only: lost when Safari starts this copy's background again, every tab with a
// new id. A click on a page as it started (the real screen, 2026-12-19): the page it went to never said, the row and
// address left on the page before, and the item's next show made its page again in a new tab.)
test('hostTags: after its background started again, each item\'s tab found again from the app\'s word, never guessed; a page gone to then said', async () => {
  const f = fakeTabs([
    // Main (505): the item shown went to another page (its tab in front); another item's tab at its address; the
    // person's own page; a pane (508); the card (509); the person's own window (600).
    { id: 1, windowId: 505, url: 'https://walmart.example/', active: true },
    { id: 2, windowId: 505, url: 'https://b.example/page#x', active: false },
    { id: 3, windowId: 505, url: 'https://own.example/', active: false },
    { id: 4, windowId: 508, url: 'https://c.example/', active: true },
    { id: 5, windowId: 509, url: 'https://card.example/', active: true },
    { id: 6, windowId: 600, url: 'https://a.example/', active: true },
  ]);
  const said: [number, Record<string, unknown>][] = [];
  const sent: [number, unknown][] = [];
  const api = { ...f.api, sendMessage: async (id: number, m: unknown) => { sent.push([id, m]); } };
  const h = createHostedTabs(() => api, async (d) => d, (w, m) => { said.push([w, m]); return true; });
  const answer = await h.retag({ windows: [
    { windowId: 505, role: 'main', front: 't-aaaa', items: [{ itemId: 't-aaaa', url: 'https://a.example/', pinned: true }, { itemId: 't-bbbb', url: 'https://b.example/page' }, { itemId: 't-dddd', url: 'https://d.example/' }] },
    { windowId: 508, role: 'pane', front: null, items: [{ itemId: 't-cccc', url: 'https://c.example' }] },
    { windowId: 509, role: 'card', front: CARD_ITEM, items: [{ itemId: CARD_ITEM, url: 'https://card.example/' }, { itemId: 't-eeee', url: 'https://card.example/' }] },
  ] });
  assert.deepEqual([...h.tags()].sort(), [['peek-card', 5], ['t-aaaa', 1], ['t-bbbb', 2], ['t-cccc', 4]], 'the shown one by its window\'s front tab, the others by their address; d has none: none');
  assert.deepEqual(answer.tags.map((t) => [t.itemId, t.tabId, t.url]), [['t-aaaa', 1, 'https://walmart.example/'], ['t-bbbb', 2, 'https://b.example/page#x'], ['t-cccc', 4, 'https://c.example/'], [CARD_ITEM, 5, 'https://card.example/']]);
  assert.deepEqual(f.calls, [], 'nothing made, moved or closed');
  assert.ok(h.isHosted(505) && h.isHosted(508) && h.isCard(509) && !h.isHosted(600), 'its windows the app\'s again; the person\'s never');
  assert.ok(h.isPinned(1) && !h.isPinned(2), 'a pin\'s tab: its links open the card again');
  assert.deepEqual(sent, [[1, { type: 'peekPinned', on: true }], [5, { type: 'cardWindow', on: true }]]);
  // Its next load is said again (its row and address follow it), and the person's own tab never.
  h.tabUpdated(1, { status: 'complete' }, { id: 1, windowId: 505, url: 'https://walmart.example/cart', title: 'Cart', status: 'complete' });
  h.tabUpdated(3, { status: 'complete' }, { id: 3, windowId: 505, url: 'https://own.example/', title: 'Own', status: 'complete' });
  assert.deepEqual(said, [[505, { type: 'visit', itemId: 't-aaaa', tabId: 1, url: 'https://walmart.example/cart', title: 'Cart', load: true }]]);
  // Its next show takes the tab tagged, one Safari call (no page made again).
  assert.deepEqual(await h.show({ windowId: 505, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 1, created: false });
  assert.deepEqual(f.calls, ['update 1 active']);
});

test('hostTags: a tag still kept is kept; the shown one\'s front tab never taken when it\'s another item\'s page, or several are at its address', async () => {
  const f = fakeTabs([
    { id: 1, windowId: 9, url: 'https://a.example/', active: true },
    { id: 2, windowId: 9, url: 'https://b.example/', active: false },
  ]);
  const h = createHostedTabs(() => f.api);
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  assert.equal(h.tags().get('t-aaaa'), 1);
  // (Kept: never moved to another tab at its address.)
  f.tabs.set(3, { id: 3, windowId: 9, url: 'https://a.example/', active: false });
  await h.retag({ windows: [{ windowId: 9, role: 'main', front: 't-aaaa', items: [{ itemId: 't-aaaa', url: 'https://a.example/' }] }] });
  assert.equal(h.tags().get('t-aaaa'), 1);
  // The front tab at another of its items' addresses: not the shown one's (b gets it by its address).
  const g = fakeTabs([{ id: 1, windowId: 9, url: 'https://b.example/', active: true }]);
  const h2 = createHostedTabs(() => g.api);
  await h2.retag({ windows: [{ windowId: 9, role: 'main', front: 't-aaaa', items: [{ itemId: 't-aaaa', url: 'https://a.example/' }, { itemId: 't-bbbb', url: 'https://b.example/' }] }] });
  assert.deepEqual([...h2.tags()], [['t-bbbb', 1]]);
  // Two tabs at its address: none (never a guess), the front tab not taken either.
  const k = fakeTabs([{ id: 1, windowId: 9, url: 'https://z.example/', active: true }, { id: 2, windowId: 9, url: 'https://a.example/', active: false }, { id: 3, windowId: 9, url: 'https://a.example/', active: false }]);
  const h3 = createHostedTabs(() => k.api);
  await h3.retag({ windows: [{ windowId: 9, role: 'main', front: 't-aaaa', items: [{ itemId: 't-aaaa', url: 'https://a.example/' }] }] });
  assert.deepEqual([...h3.tags()], []);
  // What isn't a window or an item: nothing; the card's item only in the card's window.
  const n = await h3.retag({ windows: [{ windowId: 'x', items: [] }, { windowId: 9, role: 'main', front: CARD_ITEM, items: [{ itemId: CARD_ITEM, url: 'https://z.example/' }] }, null] });
  assert.deepEqual(n, { tags: [] });
  assert.equal(h3.isCard(9), false);
  assert.deepEqual(await createHostedTabs(() => k.api).retag({}), { tags: [] });
});

test('hostTags is a request the app may make', async () => {
  const { APP_REQUESTS } = await import('../extension/background/link.ts');
  assert.ok(APP_REQUESTS.has('hostTags'));
});

test('hostMayClose: the item\'s tab asked as sleep would ask it (its window\'s close past the app\'s cap), the app\'s never-sleep list passed on; no tab: nothing to lose', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => f.api);
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  const asked: unknown[] = [];
  const check = async (tabId: number, sites: unknown) => { asked.push([tabId, sites]); return { ok: false, why: 'edited' }; };
  assert.deepEqual(await h.mayClose({ itemId: 't-aaaa', neverSleepSites: ['b.example'] }, check), { ok: false, why: 'edited' });
  assert.deepEqual(asked, [[100, ['b.example']]]);
  assert.deepEqual(await h.mayClose({ itemId: 't-bbbb' }, check), { ok: true, why: 'no tab' }, 'not asked');
  assert.equal(asked.length, 1);
  await assert.rejects(h.mayClose({}, check), /no item/);
  assert.deepEqual(f.calls.filter((c) => c.startsWith('remove')), ['remove 1'], 'nothing closed by asking (its new-tab page went as the tab came)');
});

// An item's own popup (Windows' item windows, feat/item-popups): Chromium never moves a tab into a popup, so the popup is
// made around the item's own tab (its page kept), a blank left in a Margin window it would empty; an item with no tab:
// at its address, that tab tagged as the item's. Its tab's title once its page is drawn: the app's evidence.
test('popupFor: an item\'s popup made around its own tab, or at its address when it has none; its title once drawn', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100, alone in window 9)
  f.calls.length = 0;
  const made: Record<string, unknown>[] = [];
  const create = async (p: Record<string, unknown>) => {
    made.push(p);
    if (p.tabId != null) { const t = f.tabs.get(p.tabId as number)!; t.windowId = 60; return { id: 60, type: 'popup', tabs: [{ ...t, title: 'A', status: 'complete' }] }; }
    const t = { id: 200, windowId: 61, url: String(p.url), active: true };
    f.tabs.set(200, t);
    return { id: 61, type: 'popup', tabs: [{ ...t, title: '', status: 'loading' }] };
  };
  const a = await h.popupFor('t-aaaa', 'https://a.example/', create);
  assert.deepEqual(made[0], { type: 'popup', tabId: 100, focused: true }, 'around its own tab');
  assert.equal(a?.win.id, 60);
  assert.equal(a?.title, 'A', 'drawn: its title');
  assert.deepEqual(f.calls, ['create 9 about:blank'], 'its Margin window kept with a blank tab, nothing reloaded');
  // Shown there next: found where it is, never moved or made again.
  f.calls.length = 0;
  assert.deepEqual(await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false });
  // No tab of it: at its address, the new tab its item's; no title while loading.
  const b = await h.popupFor('t-bbbb', 'https://b.example/', create);
  assert.deepEqual(made[1], { type: 'popup', url: 'https://b.example/', focused: true });
  assert.equal(b?.title, undefined);
  assert.deepEqual(await h.show({ windowId: 61, itemId: 't-bbbb', url: 'https://b.example/' }), { tabId: 200, created: false });
  // No address it may open, or the browser refuses: null.
  assert.equal(await h.popupFor('t-cccc', 'javascript:alert(1)', create), null);
  assert.equal(await h.popupFor('t-dddd', 'https://d.example/', async () => null), null);
});

/** A browser's windows over `fakeTabs`: one made around a tab takes it, an emptied one is gone. */
function fakeWindows(f: ReturnType<typeof fakeTabs>, list: Record<number, string>) {
  const wins = new Map(Object.entries(list).map(([id, type]) => [Number(id), { id: Number(id), type, left: 200, top: 40, width: 1000, height: 800 }]));
  const made: Record<string, unknown>[] = [], removed: number[] = [], fronted: number[] = [];
  let next = 500;
  return {
    wins, made, removed, fronted,
    async get(id: number) { const w = wins.get(id); if (!w) throw new Error('No window'); return { ...w }; },
    async create(p: Record<string, unknown>) {
      made.push(p);
      const w = { id: next++, type: String(p.type), left: Number(p.left ?? 0), top: Number(p.top ?? 0), width: Number(p.width ?? 500), height: Number(p.height ?? 500) };
      wins.set(w.id, w);
      const t = f.tabs.get(p.tabId as number);
      if (t) { const from = t.windowId; t.windowId = w.id; if (![...f.tabs.values()].some((o) => o.windowId === from)) wins.delete(from); }
      return { ...w };
    },
    async remove(id: number) { removed.push(id); wins.delete(id); },
    async update(id: number, to: Record<string, unknown>) { if (to.focused) fronted.push(id); },
  };
}

// Chrome's and Edge's toolbar for a moment (the Mac's page toolbar's two buttons): a popup has none, so an ordinary window
// is made around the item's tab and a popup again after it, nothing loaded again.
test('toolbar: an ordinary window around the item\'s tab, then a popup again, its page never loaded again', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
  const w = fakeWindows(f, { 60: 'popup' });
  f.calls.length = 0;
  assert.deepEqual(await h.toolbar({ itemId: 't-aaaa', on: false }, w), { windowId: 60, bounds: { left: 200, top: 40, width: 1000, height: 800 }, page: null }, 'a popup already');
  Object.assign(f.tabs.get(100)!, { width: 1000, height: 767 });
  assert.deepEqual((await h.toolbar({ itemId: 't-aaaa' }, w))?.page, { width: 1000, height: 767 }, 'only asked how it is');
  assert.equal(w.made.length, 0);
  const on = await h.toolbar({ itemId: 't-aaaa', on: true }, w);
  assert.deepEqual(w.made, [{ type: 'normal', tabId: 100, focused: true, left: 200, top: 40, width: 1000, height: 800 }], 'where the popup was');
  assert.deepEqual(on, { windowId: 500, bounds: { left: 200, top: 40, width: 1000, height: 800 }, page: null });
  assert.ok(h.isHosted(500) && !w.wins.has(60), 'the app\'s, the emptied popup gone');
  assert.deepEqual(await h.toolbar({ itemId: 't-aaaa', on: true }, w), { ...on, page: { width: 1000, height: 767 } }, 'asked again: as it is');
  const off = await h.toolbar({ itemId: 't-aaaa', on: false, bounds: { left: 200.4, top: 8, width: 1000, height: 832 } }, w);
  assert.deepEqual(off, { windowId: 501, bounds: { left: 200, top: 8, width: 1000, height: 832 }, page: null }, 'where the app asks');
  assert.equal(w.made[1].type, 'popup');
  assert.deepEqual(f.calls, [], 'no tab made, moved, sent anywhere or closed: no blank left behind either');
  assert.deepEqual(await h.show({ windowId: 501, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false });
  await h.toolbar({ itemId: 't-aaaa', on: true, background: true }, w);
  assert.equal(w.made[2].focused, false, 'out of sight: never the keys');
  await h.toolbar({ itemId: 't-aaaa', on: false }, w);
  // No such tab, the browser refusing, the card, no item.
  assert.equal(await h.toolbar({ itemId: 't-zzzz', on: true }, w), null);
  assert.equal(await h.toolbar({ itemId: 't-aaaa', on: true }, { ...w, create: async () => { throw new Error('no'); } }), null);
  assert.equal(f.tabs.get(100)!.windowId, 503, 'left as it was');
  await assert.rejects(h.toolbar({ itemId: 'peek-card', on: true }, w), /no item/);
});

// Chrome and Edge set to go on where the person left off put their last windows into the first ordinary one made while none is
// open, an extension's too: the app asks first, has the browser open them itself, and waits here till they're all there.
test('ordinaryWindow: one of the browser\'s own is there; those being opened are waited for, the last of them too', async () => {
  const h = createHostedTabs(() => withMove(fakeTabs([])));
  const w = fakeWindows(fakeTabs([]), { 60: 'popup' }), asked: unknown[] = [];
  const wins = { ...w, async getAll(q: { windowTypes?: string[] }) { asked.push(q); return [...w.wins.values()].filter((o) => q.windowTypes!.includes(o.type)); } };
  assert.deepEqual(await h.ordinaryWindow({}, wins), { there: false }, 'only a popup, answered at once');
  assert.deepEqual(asked, [{ windowTypes: ['normal'] }]);
  const add = (id: number) => { w.wins.set(id, { id, type: 'normal', left: 0, top: 0, width: 800, height: 600 }); };
  let done = false;
  const all = h.ordinaryWindow({ waits: true }, wins).finally(() => { done = true; });
  await elapse(120, 'the browser takes a moment to open the first');
  add(70);
  await elapse(150, 'and another for the next');
  assert.ok(!done, 'one there: more may come');
  add(71);
  await elapse(150, 'less than it waits after the last one');
  assert.ok(!done, 'counted from the last one');
  assert.deepEqual(await all, { there: true });
  assert.deepEqual(await h.ordinaryWindow({}, wins), { there: true });
  assert.deepEqual(await h.ordinaryWindow({}, w), { there: false }, 'a browser that can\'t say: none');
  assert.deepEqual(await h.ordinaryWindow({}, { ...w, getAll: async () => { throw new Error('no'); } }), { there: false });
});

test('toolbar: what an extension opened beside the page meanwhile: a window of its own; a web page left to the app; a blank one closed', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]);
  const pushed: Record<string, unknown>[] = [];
  const h = createHostedTabs(() => withMove(f), async (d) => d, (_, msg) => pushed.push(msg));
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
  const w = fakeWindows(f, { 60: 'popup' });
  await h.toolbar({ itemId: 't-aaaa', on: true }, w);
  const options = { id: 301, windowId: 500, url: 'chrome-extension://abc/options.html', active: false };
  const site = { id: 302, windowId: 500, url: 'https://new.example/', active: true };
  for (const t of [options, site, { id: 303, windowId: 500, url: 'chrome://newtab/', active: false }]) f.tabs.set(t.id, t);
  assert.equal(await h.createdTarget(site, w), true, 'said to the app, with no opener named');
  assert.equal(pushed.at(-1)?.openerItemId, 't-aaaa');
  f.calls.length = 0;
  await h.toolbar({ itemId: 't-aaaa', on: false }, w);
  assert.deepEqual(w.made.slice(1).map((p) => [p.type, p.tabId]), [['popup', 100], ['popup', 301]], 'the item\'s, then the extension\'s page over it');
  assert.equal(f.tabs.get(302)!.windowId, 500, 'the app\'s to take');
  await elapse(1600, 'the app has 1.5 s to take a page as an item');
  assert.equal(w.made.at(-1)!.tabId, 302, 'not taken: a window of its own');
  assert.ok(!w.wins.has(500) || ![...f.tabs.values()].some((t) => t.windowId === 500));
});

test('toolbar: the browser\'s settings opened in it, their tab one that may not move: opened anew in a window of their own, once', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]), h = staying(f);
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
  const w = fakeWindows(f, { 60: 'popup' }), create = w.create.bind(w), again: Promise<boolean>[] = [];
  await h.toolbar({ itemId: 't-aaaa', on: true }, w);
  h.windowFocused(500, w);
  f.tabs.set(301, { id: 301, windowId: 500, url: 'chrome://settings/', active: true });
  w.create = async (p) => {
    const win = await create(p);
    if (p.url) { const tab = { id: 400, windowId: win.id, url: String(p.url), active: true }; f.tabs.set(400, tab); again.push(h.ownPage({ ...tab }, w, true)); }
    return win;
  };
  await h.toolbar({ itemId: 't-aaaa', on: false }, w);
  assert.deepEqual(w.made.slice(1).map((p) => [p.type, p.tabId, p.url]), [['popup', 100, undefined], ['popup', undefined, 'chrome://settings/']]);
  assert.deepEqual(await Promise.all(again), [false], 'not taken for one the person opened');
  assert.deepEqual([f.tabs.has(301), f.tabs.has(400)], [false, true]);
});

test('toolbar: only asked, says when an extension\'s own tab is in front of the item\'s; hold: the item\'s tab in that window, no other window\'s', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }, { id: 101, windowId: 70, url: 'https://b.example/', active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
  const w = fakeWindows(f, { 60: 'popup', 70: 'normal' }), held: [number, boolean | undefined][] = [];
  const hold = async (tabId: number, on?: boolean) => { held.push([tabId, on]); return true; };
  assert.equal((await h.toolbar({ itemId: 't-aaaa' }, w))?.behind, undefined);
  assert.deepEqual(await h.hold({ windowId: 60, on: true }, hold), { held: true });
  f.tabs.get(100)!.active = false;
  f.tabs.set(301, { id: 301, windowId: 60, url: 'chrome-extension://abc/page.html', active: true });
  assert.equal((await h.toolbar({ itemId: 't-aaaa' }, w))?.behind, true);
  assert.deepEqual(await h.hold({ windowId: 60, on: false }, hold), { held: true });
  assert.deepEqual(await h.hold({ windowId: 60 }, hold), { held: true });
  assert.deepEqual(held, [[100, true], [100, false], [100, undefined]], 'the item\'s, behind the extension\'s own; with no `on`, whether it\'s drawn');
  for (const ask of [{ windowId: 70, on: true }, { windowId: 99, on: true }, { windowId: 70 }, { windowId: 60, on: 1 }, {}]) assert.deepEqual(await h.hold(ask, hold), { held: false });
  assert.equal(held.length, 3, 'the person\'s own window: never');
  assert.deepEqual(await h.hold({ windowId: 60, on: true }, async () => false), { held: false }, 'a page that doesn\'t scroll, or didn\'t answer');
});

test('browserPage: the browser\'s own page about the item\'s site over its window, one at a time, gone once something else is in front', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example:8443/path?q=1', active: true }, { id: 101, windowId: 61, url: 'about:blank', active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example:8443/path?q=1' });
  await h.show({ windowId: 61, itemId: 't-bbbb', url: 'about:blank' });
  const w = fakeWindows(f, { 60: 'popup', 61: 'popup' });
  assert.deepEqual(await h.browserPage({ itemId: 't-aaaa', page: 'site' }, w), { windowId: 500 });
  assert.deepEqual(w.made[0], { type: 'popup', url: 'chrome://settings/content/siteDetails?site=https%3A%2F%2Fa.example%3A8443', focused: true, left: 270, top: 100, width: 860, height: 680 });
  h.windowFocused(500, w);
  assert.deepEqual(w.removed, [], 'in front itself');
  await h.browserPage({ itemId: 't-aaaa', page: 'extensions' }, w);
  assert.deepEqual(w.removed, [500], 'one at a time');
  assert.equal(w.made[1].url, 'chrome://extensions/');
  h.windowFocused(-1, w);
  h.windowFocused(60, w);
  assert.deepEqual(w.removed, [500, 501], 'closed, once');
  await h.browserPage({ itemId: 't-aaaa', page: 'site' }, w);
  h.windowRemoved(502);
  h.windowFocused(60, w);
  assert.deepEqual(w.removed, [500, 501], 'closed by the person: nothing left to close');
  assert.equal(await h.browserPage({ itemId: 't-bbbb', page: 'site' }, w), null, 'no site');
  await assert.rejects(h.browserPage({ itemId: 't-aaaa', page: 'https://x' }, w), /not a page/);
});

// (Chrome says the new window's tab before it answers with the window: taken for one the person opened, it was closed at once.)
test('browserPage: its own window\'s tab heard of before the window is known isn\'t taken for the person\'s', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
  const w = fakeWindows(f, { 60: 'popup' }), create = w.create.bind(w), took: Promise<boolean>[] = [];
  w.create = async (p) => {
    const win = await create(p);
    const its = { id: 300 + win.id, windowId: win.id, url: String(p.url), active: true };
    f.tabs.set(its.id, its);
    took.push(h.ownPage({ ...its }, w, true));
    await elapse(20, 'the browser answers a moment later');
    return win;
  };
  h.windowFocused(60, w);
  assert.deepEqual(await h.browserPage({ itemId: 't-aaaa', page: 'site' }, w), { windowId: 500 });
  h.windowFocused(500, w);
  assert.deepEqual(await h.browserPage({ itemId: 't-aaaa', page: 'extensions' }, w), { windowId: 501 });
  h.windowFocused(501, w);
  assert.deepEqual(await Promise.all(took), [false, false]);
  assert.deepEqual([w.made.length, w.removed], [2, [500]], 'the first closed for the second, which stays');
});

// ⌘, and the browser's own menus over an item's page: a popup takes no new tab, so the browser makes an ordinary window for
// it, or takes one of the person's.
test('ownPage: a page of the browser\'s own opened from an item\'s page: over it, the window made for it gone, not before', async () => {
  for (const [url, beside] of [['about:preferences', []], ['chrome://settings/', []], ['view-source:https://a.example/', ['about:newtab']]] as [string, string[]][]) {
    const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]);
    const h = createHostedTabs(() => withMove(f));
    await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
    const w = fakeWindows(f, { 60: 'popup', 70: 'normal' });
    h.windowFocused(60, w);
    const its = { id: 300, windowId: 70, url, active: true };
    f.tabs.set(300, its);
    beside.forEach((u, i) => f.tabs.set(310 + i, { id: 310 + i, windowId: 70, url: u, active: false }));
    for (const t of f.tabs.values()) if (t.windowId === 70 && t.id !== 300) await h.ownPage({ ...t }, w, true);
    h.windowFocused(70, w);
    const removedAt: number[] = [], create = w.create.bind(w);
    w.create = async (p) => { removedAt.push(w.removed.length); return create(p); };
    assert.equal(await h.ownPage({ ...its }, w, true), true, url);
    assert.deepEqual(w.made, [{ type: 'popup', tabId: 300, focused: true, left: 270, top: 100, width: 860, height: 680 }]);
    assert.deepEqual([removedAt, w.removed], [[0], [70]], 'its first window closed after');
    assert.ok(!h.isHosted(500));
    // (Chrome gives the keys to the item's window as the other one closes.)
    h.windowFocused(500, w);
    h.windowFocused(60, w);
    assert.deepEqual([w.fronted, w.removed], [[500], [70]], 'the keys back to it');
    h.windowFocused(500, w);
    h.windowFocused(-1, w);
    await elapse(800, 'what the browser does with the keys is over');
    assert.deepEqual(w.removed, [70], 'another app in front: it stays');
    h.windowFocused(60, w);
    assert.deepEqual(w.removed, [70, 500], 'a click in the item\'s page: gone');
    assert.equal(h.windowRemoved(500, w), true, 'one of Margin\'s');
    assert.equal(h.windowRemoved(70, w), false);
  }
});

test('ownPage: nothing else is taken: a web page, a new tab\'s, one behind, one from no item\'s page, an item\'s, one there before', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
  const w = fakeWindows(f, { 60: 'popup', 70: 'normal' });
  const open = async (id: number, url: string, { active = true, fresh = true, windowId = 70 } = {}) => {
    const t = { id, windowId, url, active };
    f.tabs.set(id, t);
    return h.ownPage({ ...t }, w, fresh);
  };
  assert.equal(await open(300, 'about:preferences'), false, 'no item\'s page had the keys');
  h.windowFocused(60, w);
  for (const url of ['https://b.example/', 'about:blank', 'about:newtab', 'about:home', 'about:sessionrestore', 'chrome://newtab/', 'chrome://new-tab-page/', 'edge://newtab', 'about:neterror?e=dnsNotFound', 'moz-extension://abc/p.html', '']) {
    assert.equal(await open(301, url), false, url);
  }
  assert.equal(await open(302, 'about:preferences', { active: false }), false, 'not the one opened');
  assert.equal(await open(303, 'about:preferences', { fresh: false }), false, 'there before');
  assert.equal(await open(304, 'about:preferences', { windowId: 60 }), false, 'in the item\'s own window');
  assert.deepEqual([w.made, w.removed], [[], []]);
  // Its address known a moment after it was made: taken then.
  assert.equal(await open(305, 'about:blank'), false);
  f.tabs.get(305)!.url = 'about:addons';
  h.windowFocused(70, w);
  assert.equal(await h.ownPage({ ...f.tabs.get(305)! }, w), true);
});

// (Brave goes down as a window closes that its settings' tab was moved to: opened there anew, the first one closed. Its window
// goes with it, or by itself with one more tab in it; with two left Brave would ask first: left to the person.)
const staying = (f: ReturnType<typeof fakeTabs>) => createHostedTabs(() => withMove(f), undefined, undefined, undefined, undefined, () => false);
test('ownPage: a page whose tab may not move: opened over the item\'s anew, its first tab closed after', async () => {
  for (const beside of [0, 1, 2]) {
    const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]);
    const h = staying(f);
    await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
    const w = fakeWindows(f, { 60: 'popup', 70: 'normal' }), create = w.create.bind(w), again: Promise<boolean>[] = [];
    // (The new window's own tab is said before the window is known, as Chrome does.)
    w.create = async (p) => {
      const win = await create(p), tab = { id: 400, windowId: win.id, url: String(p.url), active: true };
      assert.deepEqual([w.removed, f.tabs.has(300)], [[], true], 'nothing closed before');
      f.tabs.set(400, tab);
      again.push(h.ownPage({ ...tab }, w, true));
      return win;
    };
    h.windowFocused(60, w);
    for (let id = 310; id < 310 + beside; id++) { f.tabs.set(id, { id, windowId: 70, url: 'chrome://newtab/', active: false }); await h.ownPage({ ...f.tabs.get(id)! }, w, true); }
    const its = { id: 300, windowId: 70, url: 'chrome://settings/', active: true };
    f.tabs.set(300, its);
    h.windowFocused(70, w);
    assert.equal(await h.ownPage({ ...its }, w, true), true);
    assert.deepEqual(w.made, [{ type: 'popup', url: 'chrome://settings/', focused: true, left: 270, top: 100, width: 860, height: 680 }]);
    assert.deepEqual(await Promise.all(again), [false], 'the new one is Margin\'s');
    assert.deepEqual([w.removed, f.tabs.has(300), f.tabs.has(400)], [beside === 1 ? [70] : [], false, true], `${beside} beside it`);
    h.windowFocused(500, w);
    await elapse(800, 'what the browser does with the keys is over');
    h.windowFocused(60, w);
    assert.deepEqual(w.removed.slice(-1), [500], 'a click in the item\'s page: gone');
  }
});

test('ownPage: in the person\'s own window, or the one a run\'s first is, with their tabs of the last time in it: the item\'s in front first, nothing of theirs closed', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
  const w = fakeWindows(f, { 60: 'popup', 70: 'normal' });
  const front = w.update.bind(w), order: string[] = [], create = w.create.bind(w);
  w.update = async (id, to) => { order.push(`front ${id}`); await front(id, to); h.windowFocused(id, w); };
  w.create = async (p) => { order.push('made'); return create(p); };
  h.windowFocused(60, w);
  // (Made with it, their addresses not known yet.)
  const all = [300, 301, 302].map((id) => ({ id, windowId: 70, url: id === 300 ? 'about:preferences' : 'about:blank', active: id === 300 }));
  for (const t of all) f.tabs.set(t.id, t);
  for (const t of all.slice(1)) await h.ownPage({ ...t }, w, true);
  h.windowFocused(70, w);
  assert.equal(await h.ownPage({ ...all[0] }, w, true), true);
  assert.deepEqual(order, ['front 60', 'front 60', 'made'], 'a window is made on the Desktop that\'s shown');
  assert.deepEqual(w.removed, []);
  assert.deepEqual([...f.tabs.values()].filter((t) => t.windowId === 70).map((t) => t.id), [301, 302]);
  // Again, in that window: theirs, older than this one.
  h.windowRemoved(500, w);
  h.windowFocused(60, w);
  await elapse(1550, 'their tabs were there before');
  order.length = 0;
  const next = { id: 303, windowId: 70, url: 'about:addons', active: true };
  f.tabs.get(301)!.active = false;
  f.tabs.set(303, next);
  h.windowFocused(70, w);
  assert.equal(await h.ownPage({ ...next }, w, true), true);
  assert.deepEqual([order, w.removed], [['front 60', 'made'], []]);
  // The item's window closing takes it along: left there, the browser would open it again next time.
  h.windowRemoved(60, w);
  assert.deepEqual(w.removed, [501]);
});

test('toolbar: a run\'s first ordinary window with the person\'s tabs of the last time put in it: left to them, the item\'s is the next', async () => {
  const f = fakeTabs([{ id: 100, windowId: 60, url: 'https://a.example/', active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 60, itemId: 't-aaaa', url: 'https://a.example/' });
  const w = fakeWindows(f, { 60: 'popup' }), create = w.create.bind(w);
  w.create = async (p) => {
    const win = await create(p);
    if (win.id === 500) for (const id of [301, 302]) {
      f.tabs.set(id, { id, windowId: 500, url: 'about:blank', active: false });
      assert.equal(await h.ownPage({ id, windowId: 500, url: 'about:addons', active: false }, w, true), false, 'never taken for one just opened');
    }
    return win;
  };
  const on = h.toolbar({ itemId: 't-aaaa', on: true }, w);
  await elapse(60, 'the browser puts theirs on its own Desktop, and in front');
  h.windowFocused(500, w);
  assert.equal((await on)?.windowId, 501);
  assert.deepEqual([w.fronted, w.removed], [[501], []], 'the item\'s in front again');
  assert.deepEqual([...f.tabs.values()].filter((t) => t.windowId === 500).map((t) => t.id), [301, 302]);
  assert.ok(h.isHosted(501) && !h.isHosted(500));
});

// The card's popup (Windows' Chrome and Edge, task 2 C): Chromium puts a tab made in a popup into the person's own normal
// window, so none is ever left in one. Closed, its page is blanked where it is (the popup kept for the next card);
// Expand in place makes it the new item's own popup, its tab the item's, nothing moved.
test('the card\'s popup: closed by blanking its page in place, never a tab made in it; expanded in place, the item\'s own', async () => {
  const f = fakeTabs([]);
  const h = createHostedTabs(() => withMove(f));
  const create = async (p: Record<string, unknown>) => {
    const t = { id: 300, windowId: 80, url: String(p.url), active: true };
    f.tabs.set(300, t);
    return { id: 80, type: 'popup', tabs: [{ ...t, title: '', status: 'loading' }] };
  };
  assert.equal((await h.popupFor('peek-card', 'https://docs.example.org/', create))?.win.id, 80);
  await h.show({ windowId: 80, itemId: 'peek-card', url: 'https://docs.example.org/', role: 'card' });
  assert.ok(h.isCard(80));
  f.calls.length = 0;
  assert.deepEqual(await h.closeCard(), { closed: true, blanked: true });
  assert.deepEqual(f.calls, ['update 300 about:blank'], 'its page blanked where it is: no tab made, none closed');
  // The next card: the same tab sent to its page.
  f.calls.length = 0;
  await h.show({ windowId: 80, itemId: 'peek-card', url: 'https://two.example/', role: 'card', fresh: true });
  assert.deepEqual(f.calls.filter((c) => c.startsWith('update 300 https')), ['update 300 https://two.example/ active']);
  // Expand in place: the popup the item's own, nothing moved.
  f.calls.length = 0;
  assert.deepEqual(await h.promotePeek({ fromItemId: 'peek-card', toItemId: 't-new1', inPlace: true }), { ok: true, tabId: 300, inPlace: true });
  assert.ok(!h.isCard(80) && h.isHosted(80));
  assert.deepEqual(f.calls.filter((c) => !c.startsWith('update')), [], 'never a tab made, moved or closed');
  assert.deepEqual(await h.show({ windowId: 80, itemId: 't-new1', url: 'https://two.example/' }), { tabId: 300, created: false });
  // Not the card's popup any more: in place refused; its tab retagged where it is (no window named) instead.
  assert.deepEqual(await h.promotePeek({ fromItemId: 'peek-card', toItemId: 't-new2', inPlace: true }), { ok: false });
});

test('the card\'s tab retagged where it is (Expand\'s fallback): the item\'s, its own popup then made around it; never a blank left in a popup', async () => {
  const f = fakeTabs([]);
  const h = createHostedTabs(() => withMove(f));
  const create = async (p: Record<string, unknown>) => {
    if (p.tabId != null) { const t = f.tabs.get(p.tabId as number)!; t.windowId = 81; return { id: 81, type: 'popup', tabs: [{ ...t }] }; }
    const t = { id: 301, windowId: 80, url: String(p.url), active: true };
    f.tabs.set(301, t);
    return { id: 80, type: 'popup', tabs: [{ ...t }] };
  };
  await h.popupFor('peek-card', 'https://docs.example.org/', create);
  await h.show({ windowId: 80, itemId: 'peek-card', url: 'https://docs.example.org/', role: 'card' });
  assert.deepEqual(await h.promotePeek({ fromItemId: 'peek-card', toItemId: 't-new3' }), { ok: true, tabId: 301, moved: false });
  f.calls.length = 0;
  const made = await h.popupFor('t-new3', 'https://docs.example.org/', create);
  assert.equal(made?.win.id, 81, 'around its tab');
  assert.deepEqual(f.calls, [], 'no blank made in the card\'s popup (it would land in the person\'s window)');
});

// A popup's tab back in a normal window as Margin quits (MacPro, 2026-12-01: never closed with its page): into one of the
// person's own normal windows of the profile (never one of Margin's), or one made around it, not focused.
test('popupOut: a popup\'s tab moved into a normal window of the person\'s, or one made around it; never into Margin\'s', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 2, windowId: 70, url: 'https://own.example/', active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  const create = async (p: Record<string, unknown>) => { const t = f.tabs.get(p.tabId as number)!; t.windowId = p.type === 'popup' ? 60 : 71; return { id: t.windowId, type: String(p.type ?? 'normal') }; };
  await h.popupFor('t-aaaa', 'https://a.example/', create);
  const windows = (list: { id: number, type: string }[]) => ({ async getAll() { return list; }, create });
  f.calls.length = 0;
  assert.equal(await h.popupOut(60, windows([{ id: 9, type: 'normal' }, { id: 60, type: 'popup' }, { id: 70, type: 'normal' }])), 'moved');
  assert.deepEqual(f.calls, ['move 100 70 -1'], 'into the person\'s own window 70, never Margin\'s 9');
  // None of the person's: a normal window made around it, not focused.
  await h.popupFor('t-aaaa', 'https://a.example/', create);
  assert.equal(await h.popupOut(60, windows([{ id: 9, type: 'normal' }, { id: 60, type: 'popup' }])), 'made');
  assert.equal(f.tabs.get(100)!.windowId, 71);
  assert.equal(await h.popupOut(9, windows([{ id: 9, type: 'normal' }])), 'not a popup');
});

test('opener fallback: one report per new tab even when its address arrives later', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const pushed: Record<string, unknown>[] = [];
  const h = createHostedTabs(() => withMove(f), async (d) => d, (_, msg) => pushed.push(msg));
  const windows = { async get() { return { type: 'normal' }; } };
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  const tab = { id: 300, windowId: 9, openerTabId: 100, url: 'about:blank', active: false };
  f.tabs.set(tab.id, tab);
  assert.equal(await h.createdTarget(tab, windows), false);
  assert.equal(await h.targetAddress(300, 'https://new.example/', windows), true);
  assert.equal(await h.targetAddress(300, 'https://redirect.example/', windows), false);
  assert.equal(await h.createdTarget({ ...tab, id: 301 }, windows), false);
  h.forgetTarget(301);
  assert.equal(await h.targetAddress(301, 'https://gone.example/', windows), false);
  assert.deepEqual(pushed, [{ type: 'hostTabOpened', openerItemId: 't-aaaa', tabId: 300, url: 'https://new.example/', active: false, windowType: 'normal' }]);
});

// (Safari says no opener for a page's new tab (no `openerTabId`) and has no onCreatedNavigationTarget: a result link
// that opens a new tab showed its page in Margin's page area while Margin's row and address stayed on the page before,
// the real screen 2026-12-19. Its opener: the tab Margin last showed in that window.)
test('opener fallback, Safari: a new tab with no opener in one of the app\'s windows is taken as opened from the tab Margin shows there', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 7, windowId: 70, url: 'https://own.example/', active: true }]);
  const pushed: [number, Record<string, unknown>][] = [];
  const h = createHostedTabs(() => withMove(f), async (d) => d, (w, msg) => pushed.push([w, msg]));
  const windows = { async get() { return { type: 'normal' }; } };
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }); // (tab 101, the one shown now)
  const tab = { id: 300, windowId: 9, url: '', active: true };
  f.tabs.set(300, tab);
  assert.equal(await h.createdTarget(tab, windows), false, 'no address yet');
  assert.equal(await h.targetAddress(300, 'https://walmart.example/', windows), true);
  assert.deepEqual(pushed, [[9, { type: 'hostTabOpened', openerItemId: 't-bbbb', tabId: 300, url: 'https://walmart.example/', active: true, windowType: 'normal' }]]);
  // Its address known at once: said at once.
  f.tabs.set(301, { id: 301, windowId: 9, url: 'https://c.example/', active: false });
  assert.equal(await h.createdTarget({ id: 301, windowId: 9, url: 'https://c.example/', active: false }, windows), true);
  assert.equal(pushed[1][1].openerItemId, 't-bbbb');
  // Never: the person's own window, ⌘T's new-tab page, the card's window, a tab the copy makes for a show, a blank one
  // left by a move.
  f.tabs.set(302, { id: 302, windowId: 70, url: 'https://x.example/', active: true });
  assert.equal(await h.createdTarget({ id: 302, windowId: 70, url: 'https://x.example/', active: true }, windows), false);
  assert.equal(await h.createdTarget({ id: 303, windowId: 9, url: NEW_TAB, active: true }, windows), false);
  const made: number[] = [];
  const created: Promise<boolean>[] = [];
  const g = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const api = { ...withMove(g), async create(p: { windowId: number, url: string, active: boolean }) {
    const t = await g.api.create(p);
    // (Safari's onCreated for the show's own tab, heard before its create is answered.)
    made.push(t.id);
    created.push(h2.createdTarget({ ...t }, windows));
    return t;
  } };
  const said2: unknown[] = [];
  const h2 = createHostedTabs(() => api, async (d) => d, (_w, m) => said2.push(m));
  await h2.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  await h2.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' });
  assert.deepEqual(await Promise.all(created), [false, false]);
  assert.deepEqual(made, [100, 101], 'a show\'s own tabs never said as a page\'s');
  assert.deepEqual(said2.filter((m) => (m as { type: string }).type === 'hostTabOpened'), []);
  assert.equal(pushed.length, 2);
});

test('a shared browser window takes only the reported new tab and keeps its page', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => withMove(f));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  f.calls.length = 0;
  const windows = { async get() { return { type: 'normal' }; } };
  const target = { sourceTabId: 100, tabId: 300, url: 'https://new.example/' };
  f.tabs.set(300, { id: 300, windowId: 70, url: target.url, active: true });
  f.tabs.set(301, { id: 301, windowId: 70, url: target.url, active: true });
  assert.equal(await h.navigationTarget(target, windows), true);
  assert.equal(await h.navigationTarget(target, windows), false);
  assert.equal(await h.adopt({ tabId: 301, itemId: 't-cccc', sharedWindow: true }), false);
  assert.equal(await h.adopt({ tabId: 300, itemId: 't-bbbb', sharedWindow: true }), true);
  assert.deepEqual(f.calls, ['move 300 9 -1']);
  assert.equal(f.tabs.get(301)?.windowId, 70);
});

// A new tab a hosted item's page opens (feat/new-tab-items): Chromium reports it as a navigation target with the source
// tab; one whose source is a Margin item's tab in a window the app hosts is said to the app (`hostTabOpened`, for the
// source's window), with the new tab's window's type (a page's own sized window is a `popup`: the app leaves it). Then
// the app makes the item and the tab is taken as its own (`adopt`), never made again.
test('navigationTarget: a new tab from a hosted item\'s page said to the app with its window\'s type; adopt tags it', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 7, windowId: 70, url: 'https://own.example/', active: true }]);
  const pushed: [number, Record<string, unknown>][] = [];
  const h = createHostedTabs(() => withMove(f), async (d) => d, (w, msg) => pushed.push([w, msg]));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100 in window 9, hosted)
  f.tabs.set(300, { id: 300, windowId: 70, url: '', active: true });
  f.tabs.set(301, { id: 301, windowId: 71, url: '', active: false });
  const types: Record<number, string> = { 70: 'normal', 71: 'popup' };
  const windows = { async get(id: number) { return { id, type: types[id], left: 300, top: 200, width: 500, height: 400 }; } };
  assert.equal(await h.navigationTarget({ sourceTabId: 100, tabId: 300, url: 'https://new.example/' }, windows), true);
  assert.deepEqual(pushed[0], [9, { type: 'hostTabOpened', openerItemId: 't-aaaa', tabId: 300, url: 'https://new.example/', active: true, windowType: 'normal' }]);
  assert.equal(await h.navigationTarget({ sourceTabId: 100, tabId: 301, url: 'https://auth.example/' }, windows), true);
  assert.equal(pushed[1][1].windowType, 'popup', 'a page\'s own window: said as one, never an item');
  assert.deepEqual(pushed[1][1].bounds, { left: 300, top: 200, width: 500, height: 400 }, 'its bounds: the app finds it by them, kept with its item');
  assert.equal(pushed[0][1].bounds, undefined, 'a tab\'s: none');
  assert.equal(pushed[1][1].active, false);
  // From the person's own tab, or one no item has: nothing said.
  assert.equal(await h.navigationTarget({ sourceTabId: 7, tabId: 300, url: 'https://x.example/' }, windows), false);
  assert.equal(await h.navigationTarget({ sourceTabId: 999, tabId: 300, url: 'https://x.example/' }, windows), false);
  assert.equal(pushed.length, 2);
  // Adopted: the tab the new item's, shown in place, never made again; an item's tab already, or gone: refused.
  assert.equal(await h.adopt({ tabId: 300, itemId: 't-bbbb' }), true);
  f.calls.length = 0;
  const popup = await h.popupFor('t-bbbb', 'https://new.example/', async (p) => { f.tabs.get(p.tabId as number)!.windowId = 80; return { id: 80, type: 'popup' }; });
  assert.equal(popup?.win.id, 80, 'its popup made around that very tab');
  assert.deepEqual(f.calls, [], 'nothing reloaded, nothing made');
  assert.equal(await h.adopt({ tabId: 100, itemId: 't-cccc' }), false, 'another item\'s tab');
  assert.equal(await h.adopt({ tabId: 404, itemId: 't-dddd' }), false, 'gone');
});

// `window.open('')`, its address set a moment later (a payment's, an export's, "Open in…"): Chromium reports it once, at
// about:blank, and its address comes as the tab's own change (a small extension in headless Chromium, 2026-12-28).
test('a page\'s new tab that opens blank is said with its address once it has one, as its page asked for it', async () => {
  const world = async () => {
    const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
    const pushed: Record<string, unknown>[] = [], made: unknown[] = [];
    const h = createHostedTabs(() => withMove(f), async (d) => d, (_, msg) => pushed.push(msg));
    await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
    const windows = { async get(id: number) { return { id, type: id === 72 ? 'normal' : 'popup', left: 10, top: 20, width: 900, height: 700 }; }, async create(p: Record<string, unknown>) { made.push(p.tabId); return { id: 90 }; } };
    f.tabs.set(300, { id: 300, windowId: 70, url: 'about:blank', active: true });
    pushed.length = 0;
    return { f, h, windows, pushed, made };
  };
  const blank = { sourceTabId: 100, tabId: 300, url: 'about:blank' };
  for (const active of [true, false]) {
    const { h, windows, pushed, made } = await world();
    h.opensTab(100, active);
    assert.equal(await h.navigationTarget(blank, windows), false);
    assert.deepEqual([pushed, made], [[], []], 'nothing said, no window made round it, till it has one');
    assert.equal(await h.targetAddress(300, 'about:blank', windows), false);
    assert.equal(await h.targetAddress(300, 'https://pay.example/1', windows), true);
    assert.deepEqual(pushed, [{ type: 'hostTabOpened', openerItemId: 't-aaaa', tabId: 300, url: 'https://pay.example/1', active, windowType: 'normal', there: true }]);
    await until(() => made.length === 1);
    assert.equal(await h.targetAddress(300, 'https://pay.example/2', windows), false, 'once');
  }
  // Its address there while the browser is still asked about it: said once, with it.
  const race = await world();
  race.h.opensTab(100, true);
  const first = race.h.navigationTarget(blank, race.windows);
  await race.h.targetAddress(300, 'https://pay.example/1', race.windows);
  assert.equal(await first, false);
  assert.deepEqual(race.pushed.map((m) => m.url), ['https://pay.example/1']);
  // A window of a size the page asked for (a sign-in's): the app's at once, blank or not.
  const sized = await world();
  assert.equal(await sized.h.navigationTarget(blank, sized.windows), true);
  assert.equal(sized.pushed[0].windowType, 'popup');
  // One closed before it had any: nothing, ever.
  const closed = await world();
  closed.h.opensTab(100, true);
  await closed.h.navigationTarget(blank, closed.windows);
  closed.h.forgetTarget(300);
  assert.equal(await closed.h.targetAddress(300, 'https://pay.example/1', closed.windows), false);
  assert.deepEqual(closed.pushed, []);
});

test('a page a site made itself (a PDF, a print view) is a window of its opener\'s own; in Safari a tab with its name', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const pushed: Record<string, unknown>[] = [], made: unknown[] = [];
  const h = createHostedTabs(() => withMove(f), async (d) => d, (_, msg) => pushed.push(msg));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  const bounds = { left: 10, top: 20, width: 900, height: 700 };
  const windows = { async get(id: number) { return { id, type: 'popup', ...bounds }; }, async create(p: unknown) { made.push(p); return { id: 90 }; } };
  f.tabs.set(300, { id: 300, windowId: 70, url: 'blob:https://a.example/1', active: true, title: 'Invoice' } as never);
  h.opensTab(100, true);
  assert.equal(await h.navigationTarget({ sourceTabId: 100, tabId: 300, url: 'blob:https://a.example/1' }, windows), true);
  assert.deepEqual(pushed.at(-1), { type: 'hostTabOpened', openerItemId: 't-aaaa', tabId: 300, url: 'blob:https://a.example/1', active: true, windowType: 'popup', bounds, title: 'Invoice' });
  // Blank still after a second: written into by its page.
  f.tabs.set(301, { id: 301, windowId: 71, url: 'about:blank', active: true, title: 'Print' } as never);
  h.opensTab(100, true);
  assert.equal(await h.navigationTarget({ sourceTabId: 100, tabId: 301, url: 'about:blank' }, windows), false);
  const said = pushed.length;
  t.mock.timers.tick(BLANK_MS - 1);
  assert.equal(pushed.length, said);
  t.mock.timers.tick(1);
  for (let i = 0; i < 20 && pushed.length === said; i++) await Promise.resolve();
  assert.deepEqual([pushed.at(-1)!.windowType, pushed.at(-1)!.title, pushed.length], ['popup', 'Print', said + 1]);
  assert.deepEqual(made, [], 'left in the window it has');
  // Safari: a tab in the window all its pages share, said with its name; then its name as it changes, never an address.
  f.tabs.set(302, { id: 302, windowId: 9, url: 'blob:https://a.example/2', active: true, title: 'Bill' } as never);
  const shared = { async get(id: number) { return { id, type: 'normal' }; } };
  assert.equal(await h.createdTarget({ id: 302, windowId: 9, url: 'blob:https://a.example/2', active: true }, shared), true);
  assert.deepEqual([pushed.at(-1)!.windowType, pushed.at(-1)!.title], ['normal', 'Bill']);
  assert.equal(await h.adopt({ tabId: 302, itemId: 't-pdf', sharedWindow: true }), true);
  h.tabUpdated(302, { title: 'Bill 7' }, { ...f.tabs.get(302)!, title: 'Bill 7' });
  assert.deepEqual(pushed.at(-1), { type: 'visit', itemId: 't-pdf', tabId: 302, url: '', title: 'Bill 7', load: false });
});

test('tabGone: an item\'s tab closed by its page is said to the app once; its own closes, a quit and a moved tab aren\'t', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const pushed: [number, Record<string, unknown>][] = [];
  const h = createHostedTabs(() => withMove(f), async (d) => d, (w, msg) => pushed.push([w, msg]));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  await h.show({ windowId: 9, itemId: 't-bbbb', url: 'https://b.example/' }); // (tab 101)
  pushed.length = 0;
  const gone = (id: number, isWindowClosing = false) => h.tabGone(id, { windowId: 9, isWindowClosing });
  assert.equal(await gone(101), false, 'there still: only moved');
  f.tabs.delete(101);
  assert.equal(await gone(101, true), false, 'its window goes with it');
  assert.equal(await gone(777), false, 'the person\'s own');
  assert.equal(await gone(101), true);
  assert.equal(await gone(101), false, 'once');
  assert.deepEqual(pushed, [[9, { type: 'hostTabClosed', itemId: 't-bbbb', tabId: 101 }]]);
  // Closed by the app: its tag goes first.
  await h.close({ itemId: 't-aaaa' });
  assert.equal(await gone(100), false);
  assert.equal(pushed.length, 1);
});

// A quick page has loaded before it's the item's: that's said once it's in its window, shown or not (one opened behind).
test('a page a page opened, loaded before it was an item\'s: its load said once', async () => {
  for (const windowed of [true, false]) {
    const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
    const pushed: unknown[] = [];
    const h = createHostedTabs(() => withMove(f), async (d) => d, (w, msg) => pushed.push([w, msg]));
    await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
    f.tabs.set(300, { id: 300, windowId: 70, url: 'https://new.example/', active: true, title: 'New', status: 'complete' } as never);
    await h.navigationTarget({ sourceTabId: 100, tabId: 300, url: 'https://new.example/' }, { async get(id) { return { id, type: 'normal' } as never; } });
    assert.equal(await h.adopt({ tabId: 300, itemId: 't-bbbb' }), true);
    pushed.length = 0;
    const said = [[80, { type: 'visit', itemId: 't-bbbb', tabId: 300, url: 'https://new.example/', title: 'New', load: true }]];
    const move = async () => { f.tabs.get(300)!.windowId = 80; return { id: 80, type: 'popup' }; };
    if (windowed) {
      await h.popupFor('t-bbbb', 'https://new.example/', move);
      assert.deepEqual(pushed, said);
    } else { h.madeForApp(80); await move(); }
    for (let i = 0; i < 2; i++) await h.show({ windowId: 80, itemId: 't-bbbb', url: 'https://new.example/' });
    assert.deepEqual(pushed, said, windowed ? 'not again as it\'s shown' : 'as it\'s shown');
  }
});

test('opensTab: a popup its page said is a tab is said as one, once, in front or not', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const pushed: Record<string, unknown>[] = [];
  const h = createHostedTabs(() => withMove(f), async (d) => d, (_w, msg) => pushed.push(msg));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  const windows = { async get(id: number) { return { id, type: 'popup', left: 0, top: 0, width: 500, height: 400 }; } };
  const opens = async (id: number, says?: boolean) => {
    f.tabs.set(id, { id, windowId: id, url: '', active: true });
    if (says != null) h.opensTab(100, says);
    await h.navigationTarget({ sourceTabId: 100, tabId: id, url: 'https://new.example/' }, windows);
    const { windowType, active, bounds } = pushed.at(-1)!;
    return [windowType, active, bounds === undefined];
  };
  assert.deepEqual(await opens(300, true), ['normal', true, true]);
  assert.deepEqual(await opens(301), ['popup', true, false], 'the next one: a window as any');
  assert.deepEqual(await opens(302, false), ['normal', false, true], 'behind: not to be shown');
  h.opensTab(100, true);
  h.forgetTarget(100);
  assert.deepEqual(await opens(303), ['popup', true, false], 'its tab gone meanwhile');
  // A popup a page opens has an address bar: one without made at once in its place, the item's when it's asked for; one
  // that couldn't be: made then.
  const made: unknown[] = [];
  const make = async (p: Record<string, unknown>) => { made.push(p); f.tabs.get(p.tabId as number)!.windowId = 80; return { id: 80, type: 'popup' }; };
  for (const [id, item, there] of [[310, 't-bbbb', true], [311, 't-cccc', false]] as const) {
    made.length = 0;
    f.tabs.set(id, { id, windowId: id, url: '', active: true });
    h.opensTab(100, true);
    await h.navigationTarget({ sourceTabId: 100, tabId: id, url: 'https://new.example/' }, { ...windows, create: there ? make : async () => { throw new Error('no'); } });
    assert.equal(await h.adopt({ tabId: id, itemId: item }), true);
    const got = await h.popupFor(item, 'https://new.example/', make as never);
    assert.deepEqual([got?.win.id, got?.there === true], [80, there]);
    assert.deepEqual(made, [there ? { type: 'popup', tabId: id, left: 0, top: 0, width: 500, height: 400 } : { type: 'popup', tabId: id, focused: true }]);
  }
  // Its place refused (mostly off the screen): made wherever the browser puts it.
  made.length = 0;
  f.tabs.set(312, { id: 312, windowId: 312, url: '', active: true });
  h.opensTab(100, true);
  await h.navigationTarget({ sourceTabId: 100, tabId: 312, url: 'https://new.example/' }, { ...windows, create: async (p) => { if ('left' in p) throw new Error('bounds'); return make(p); } });
  await h.adopt({ tabId: 312, itemId: 't-dddd' });
  assert.equal((await h.popupFor('t-dddd', 'https://new.example/', make as never))?.there, true);
  assert.deepEqual(made, [{ type: 'popup', tabId: 312 }]);
});

test('opensBehind: a page\'s new tab behind is a popup made where the page is, without the front, and its item\'s window', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const pushed: Record<string, unknown>[] = [], made: Record<string, unknown>[] = [];
  const h = createHostedTabs(() => withMove(f), async (d) => d, (_w, msg) => pushed.push(msg));
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  const at = { left: 10, top: 20, width: 500, height: 400 };
  const wins = (refuses: (p: Record<string, unknown>) => boolean = () => false) => ({
    async get(id: number) { return { id, type: 'popup', ...at }; },
    async create(p: Record<string, unknown>) {
      made.push(p);
      if (refuses(p)) throw new Error('no');
      const id = 200 + made.length;
      f.tabs.set(id, { id, windowId: id, url: p.url as string, active: true });
      return { id, type: 'popup', tabs: [{ id }] };
    },
  });
  const url = 'https://new.example/', asked = { type: 'popup', url, focused: false };
  assert.equal(await h.opensBehind(100, url, wins()), true);
  assert.deepEqual(made, [{ ...asked, ...at }]);
  assert.deepEqual(pushed.at(-1), { type: 'hostTabOpened', openerItemId: 't-aaaa', tabId: 201, url, active: false, windowType: 'normal', there: true });
  assert.equal(await h.adopt({ tabId: 201, itemId: 't-bbbb' }), true);
  assert.deepEqual(await h.popupFor('t-bbbb', url, (async () => assert.fail('made again')) as never).then((r) => [r?.win.id, r?.there]), [201, true]);
  made.length = 0;
  assert.equal(await h.opensBehind(100, url, wins((p) => 'left' in p)), true, 'its place refused: wherever the browser puts it');
  assert.deepEqual(made, [{ ...asked, ...at }, asked]);
  const before = pushed.length;
  assert.equal(await h.opensBehind(100, url, wins(() => true)), false, 'refused: the page opens it');
  for (const [tab, to] of [[1, url], [100, 'file:///etc/hosts'], [100, 'javascript:1'], [100, null], [999, url]] as const) assert.equal(await h.opensBehind(tab, to, wins()), false);
  assert.equal(pushed.length, before);
});

test('activity reports only the hosted page, and ignores private tabs and other windows', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const said: Record<string, unknown>[] = [];
  const h = createHostedTabs(() => f.api, async d => d, (_w, m) => { said.push(m); return true; });
  const url = 'https://a.example/';
  await h.show({ windowId: 9, itemId: 't-aaaa', url });
  const tab = { id: 100, windowId: 9, url };
  h.activity({ ...tab, incognito: true }, 'audio');
  h.activity({ ...tab, id: 1 }, 'video');
  h.activity({ ...tab, windowId: 4 }, 'video');
  h.activity({ ...tab, url: 'file:///tmp/f' }, 'video');
  assert.equal(said.length, 0);
  h.activity({ ...tab, status: 'loading' }, 'video');
  assert.equal(said.length, 0);
  h.tabUpdated(100, { status: 'complete' }, tab);
  assert.deepEqual(said.map(m => m.activity ?? m.load), [true, 'video']);
  said.length = 0;
  h.activity(tab, 'download');
  h.activity(tab, 'video');
  assert.deepEqual(said, ['download','video'].map(activity => ({ type: 'visit', itemId: 't-aaaa', tabId: 100, url, activity, load: false })));
});

// ---- Margin's history: the copy says a page loaded in an item's tab Margin.app hosts, nothing else ----------------
// (margin-core session/visits.rs and library/history.rs decide what's kept; the copy only feeds the signal, from the
// tab changes background.ts already hears.)

test('history: a load done in a hosted item\'s tab is said (`visit`), at the address it ended on; then its title', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const said: [number, Record<string, unknown>][] = [];
  const h = createHostedTabs(() => f.api, async (d) => d, (w, m) => { said.push([w, m]); return true; });
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  const tab = (over: object) => ({ id: 100, windowId: 9, url: 'https://a.example/next', title: 'Next', status: 'complete', ...over });
  // A redirect's hops while loading: nothing; its load done: said once, where it ended.
  h.tabUpdated(100, { status: 'loading', url: 'https://a.example/hop' }, tab({ url: 'https://a.example/hop', status: 'loading' }));
  h.tabUpdated(100, { url: 'https://a.example/next' }, tab({ status: 'loading' }));
  assert.deepEqual(said, []);
  h.tabUpdated(100, { status: 'complete' }, tab({}));
  assert.deepEqual(said, [[9, { type: 'visit', itemId: 't-aaaa', tabId: 100, url: 'https://a.example/next', title: 'Next', load: true }]]);
  // Its title as it comes; the same title again: nothing.
  h.tabUpdated(100, { title: 'Next â€” A' }, tab({ title: 'Next â€” A' }));
  h.tabUpdated(100, { title: 'Next â€” A' }, tab({ title: 'Next â€” A' }));
  assert.deepEqual(said.slice(1), [[9, { type: 'visit', itemId: 't-aaaa', tabId: 100, url: 'https://a.example/next', title: 'Next â€” A', load: false }]]);
  // A site's own address change of a page loaded (no load of the browser's): a load again.
  h.tabUpdated(100, { url: 'https://a.example/app#/inbox' }, tab({ url: 'https://a.example/app#/inbox', title: 'Inbox' }));
  assert.deepEqual(said.at(-1), [9, { type: 'visit', itemId: 't-aaaa', tabId: 100, url: 'https://a.example/app#/inbox', title: 'Inbox', load: true }]);
  // A title for an address never said loaded in this tab: nothing.
  const n = said.length;
  h.tabUpdated(100, { title: 'Other' }, tab({ url: 'https://a.example/other', title: 'Other', status: 'loading' }));
  assert.equal(said.length, n);
});

test('a title that never stops changing is said at once, then once a second at most, its last always; a load says its own', async (t) => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const said: string[] = [];
  const h = createHostedTabs(() => f.api, async (d) => d, (_w, m) => { said.push(`${m.title}${m.load ? ' (load)' : ''}`); return true; });
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = (title: string, over: object = {}) => ({ id: 100, windowId: 9, url: 'https://a.example/', title, status: 'complete', ...over });
  const titled = (title: string) => { h.tabUpdated(100, { title }, page(title)); };
  h.tabUpdated(100, { status: 'complete' }, page('Chat'));
  for (let n = 1; n <= 10; n++) titled(`(${n}) Chat`);
  assert.deepEqual(said, ['Chat (load)', '(1) Chat'], 'the first at once');
  t.mock.timers.tick(1000);
  assert.deepEqual(said.slice(2), ['(10) Chat'], 'the last a second later');
  titled('(11) Chat');
  t.mock.timers.tick(999);
  assert.equal(said.length, 3);
  t.mock.timers.tick(1);
  assert.deepEqual(said.slice(3), ['(11) Chat']);
  t.mock.timers.tick(5000);
  titled('Chat');
  assert.deepEqual(said.slice(4), ['Chat'], 'quiet for a while: at once again');
  // The page goes on to another before its last title is said: that one's name, never the old one after it.
  titled('(12) Chat');
  h.tabUpdated(100, { status: 'complete' }, page('Next', { url: 'https://a.example/next' }));
  t.mock.timers.tick(5000);
  assert.deepEqual(said.slice(5), ['Next (load)']);
  // Its item closed meanwhile: nothing.
  h.tabUpdated(100, { title: 'Next 1' }, page('Next 1', { url: 'https://a.example/next' }));
  h.tabUpdated(100, { title: 'Next 2' }, page('Next 2', { url: 'https://a.example/next' }));
  await h.close({ itemId: 't-aaaa' });
  t.mock.timers.tick(5000);
  assert.deepEqual(said.slice(6), ['Next 1']);
});

test('sound: a hosted item\'s tab playing or muted is said (`hostSound`) as it changes, and at a show; never the person\'s own tab, a private window\'s, the card\'s', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 7, windowId: 3, url: 'https://own.example/', active: true }]);
  const said: [number, Record<string, unknown>][] = [];
  const h = createHostedTabs(() => f.api, async (d) => d, (w, m) => { said.push([w, m]); return true; });
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  assert.deepEqual(said, [], 'quiet at its show: nothing to say');
  const tab = (over: object) => ({ id: 100, windowId: 9, url: 'https://a.example/', status: 'complete', ...over });
  h.tabUpdated(100, { audible: true } as object, tab({ audible: true }));
  assert.deepEqual(said, [[9, { type: 'hostSound', itemId: 't-aaaa', audible: true, muted: false }]]);
  h.tabUpdated(100, { audible: true } as object, tab({ audible: true }));
  h.tabUpdated(100, { title: 'A' } as object, tab({ audible: true, title: 'A' }));
  assert.equal(said.length, 1, 'the same again, or another change: nothing');
  h.tabUpdated(100, { mutedInfo: { muted: true } } as object, tab({ audible: true, mutedInfo: { muted: true } }));
  h.tabUpdated(100, { audible: false } as object, tab({ audible: false, mutedInfo: { muted: true } }));
  h.tabUpdated(100, { mutedInfo: { muted: false } } as object, tab({ audible: false, mutedInfo: { muted: false } }));
  assert.deepEqual((said as [number, Record<string, unknown>][]).slice(1).map(([, m]) => [m.audible, m.muted]), [[true, true], [false, true], [false, false]]);
  // The person's own tab, a private window's, the card's: nothing.
  const n = said.length;
  h.tabUpdated(7, { audible: true } as object, { id: 7, windowId: 3, url: 'https://own.example/', audible: true } as never);
  h.tabUpdated(100, { audible: true } as object, tab({ audible: true, incognito: true }));
  await h.show({ windowId: 11, itemId: CARD_ITEM, url: 'https://c.example/', role: 'card' });
  const card = h.tags().get(CARD_ITEM)!;
  h.tabUpdated(card, { audible: true } as object, { id: card, windowId: 11, url: 'https://c.example/', audible: true } as never);
  assert.equal((said as [number, Record<string, unknown>][]).filter(([, m]) => m.type === 'hostSound').length, n);
});

test('icons: a hosted item\'s page\'s icon as the browser has it (`favIconUrl`) handed on, with its site; never the person\'s own tab\'s, the card\'s, a private window\'s', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 7, windowId: 3, url: 'https://own.example/', active: true }]);
  const icons: [string, string, number][] = [];
  const h = createHostedTabs(() => f.api, async (d) => d, () => true, (o, href, w) => { icons.push([o, href, w]); });
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  assert.ok(h.hostedItemTab(100, 9) && !h.hostedItemTab(7, 3) && !h.hostedItemTab(100, 3));
  h.tabUpdated(100, { favIconUrl: 'https://a.example/i.png' } as object, { id: 100, windowId: 9, url: 'https://a.example/page' } as never);
  assert.deepEqual(icons, [['https://a.example', 'https://a.example/i.png', 9]]);
  h.tabUpdated(100, { title: 'A' } as object, { id: 100, windowId: 9, url: 'https://a.example/page' } as never);
  h.tabUpdated(7, { favIconUrl: 'https://own.example/i.png' } as object, { id: 7, windowId: 3, url: 'https://own.example/' } as never);
  h.tabUpdated(100, { favIconUrl: 'https://a.example/i.png' } as object, { id: 100, windowId: 9, url: 'https://a.example/', incognito: true } as never);
  await h.show({ windowId: 11, itemId: CARD_ITEM, url: 'https://c.example/', role: 'card' });
  const card = h.tags().get(CARD_ITEM)!;
  h.tabUpdated(card, { favIconUrl: 'https://c.example/i.png' } as object, { id: card, windowId: 11, url: 'https://c.example/' } as never);
  assert.equal(icons.length, 1);
});

test('sound: an item shown while its tab plays (moved from another window, or its own again): said at the show', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const said: Record<string, unknown>[] = [];
  const h = createHostedTabs(() => f.api, async (d) => d, (_w, m) => { said.push(m); return true; });
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  Object.assign(f.tabs.get(100)!, { audible: true });
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' });
  assert.deepEqual(said.filter((m) => m.type === 'hostSound'), [{ type: 'hostSound', itemId: 't-aaaa', audible: true, muted: false }]);
});

test('history: never the person\'s own tab, a private window, a window Margin.app doesn\'t host, the card, a page that isn\'t on the web', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 7, windowId: 3, url: 'https://own.example/', active: true }]);
  const said: unknown[] = [];
  const h = createHostedTabs(() => f.api, async (d) => d, (_w, m) => { said.push(m); return true; });
  await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }); // (tab 100)
  const done = { status: 'complete' };
  // The person's own tab, in their own window: not an item's.
  h.tabUpdated(7, done, { id: 7, windowId: 3, url: 'https://own.example/', title: 'Own', status: 'complete' });
  // An item's tab moved to a window Margin.app doesn't host.
  h.tabUpdated(100, done, { id: 100, windowId: 3, url: 'https://a.example/', title: 'A', status: 'complete' });
  // A private window's.
  h.tabUpdated(100, done, { id: 100, windowId: 9, url: 'https://a.example/', title: 'A', status: 'complete', incognito: true });
  // Not a web page.
  for (const url of ['about:blank', 'data:text/html,x', 'blob:https://a.example/1', 'file:///x', 'safari-web-extension://abc/x.html']) {
    h.tabUpdated(100, done, { id: 100, windowId: 9, url, title: '', status: 'complete' });
  }
  assert.deepEqual(said, []);
  // Cards use cardPage only. Only completed, non-private loads carry the history marker.
  const card = fakeTabs([{ id: 2, windowId: 20, url: NEW_TAB, active: true }]);
  const told: { type?: unknown, loaded?: boolean }[] = [];
  const c = createHostedTabs(() => card.api, async (d) => d, (_w, m) => { told.push(m); return true; });
  await c.show({ windowId: 20, itemId: 'peek-card', url: 'https://c.example/', role: 'card' } as never);
  const cardTab = [...card.tabs.values()].find((t) => t.url === 'https://c.example/')!;
  c.tabUpdated(cardTab.id, { status: 'complete', url: 'https://c.example/' }, { ...cardTab, title: 'C', status: 'complete' });
  assert.equal(told.at(-1)?.loaded, true);
  c.tabUpdated(cardTab.id, done, { ...cardTab, incognito: true });
  assert.equal(told.at(-1)?.loaded, undefined);
  c.tabUpdated(cardTab.id, { title: 'new title' }, cardTab);
  assert.equal(told.at(-1)?.loaded, undefined);
  assert.ok(told.length > 0 && told.every((m) => m.type === 'cardPage'), JSON.stringify(told));
});

test('pageColor, issue #43: an item\'s page\'s colour kept for its tab and given with its next show (`color`), for the app\'s quiet loader; never the card\'s, a tab no item has, or what isn\'t a colour', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }, { id: 5, windowId: 9, url: 'https://own.example/', active: false }]);
  const h = createHostedTabs(() => f.api);
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: true }, 'nothing said yet: no colour');
  assert.equal(h.pageColor(100, '#1a2b3c'), true, 'an item\'s tab: kept');
  assert.equal(h.pageColor(5, '#ffffff'), false, 'a tab no item has (the person\'s own): not kept');
  for (const odd of ['#FFF', 'red', '#12345', '#1234567', 'rgb(1, 2, 3)', '', null, 7]) assert.equal(h.pageColor(100, odd), false, `not a colour: ${String(odd)}`);
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false, color: '#1a2b3c' }, 'its next show gives it');
  assert.equal(h.pageColor(100, '#ffffff'), true);
  assert.deepEqual(await h.show({ windowId: 9, itemId: 't-aaaa', url: 'https://a.example/' }), { tabId: 100, created: false, color: '#ffffff' }, 'the newest one');
  // The card's page: never.
  const c = fakeTabs([{ id: 2, windowId: 7, url: NEW_TAB, active: true }]);
  const k = createHostedTabs(() => c.api);
  const card = await k.show({ windowId: 7, itemId: CARD_ITEM, url: 'https://c.example/', role: 'card' });
  assert.equal(k.pageColor(card.tabId, '#000000'), false);
  assert.equal('color' in (await k.show({ windowId: 7, itemId: CARD_ITEM, url: 'https://c.example/', role: 'card' })), false);
});

test('pageColor: the card\'s page\'s colour is said to the app at once, for its close, and never kept; a private or empty page\'s isn\'t', async () => {
  const f = fakeTabs([{ id: 2, windowId: 7, url: NEW_TAB, active: true }]);
  const pushed: unknown[] = [];
  const h = createHostedTabs(() => f.api, undefined, (w, msg) => pushed.push([w, msg]));
  const url = 'https://c.example/a', { tabId: id } = await h.show({ windowId: 7, itemId: CARD_ITEM, url, role: 'card' });
  pushed.length = 0;
  assert.equal(h.pageColor(id, '#101214', { id, windowId: 7, url }), false, 'not taken: said again once it\'s a tab of its own');
  assert.deepEqual(pushed, [[7, { type: 'peekColor', url, color: '#101214' }]]);
  h.pageColor(id, '#101214', { id, windowId: 7, url, incognito: true });
  h.pageColor(id, '#101214', { id, windowId: 7, url: 'about:blank' });
  h.pageColor(id, 'red', { id, windowId: 7, url });
  h.pageColor(5, '#101214', { id: 5, windowId: 7, url });
  assert.equal(pushed.length, 1);
});

test('toolbar colours belong to hosted item tabs and leave the quiet loader alone', async () => {
  const url = 'https://a.example/';
  const f = fakeTabs([{ id: 1, windowId: 9, url, active: true }]);
  const pushed: unknown[] = [];
  const h = createHostedTabs(() => f.api, undefined, (w, msg) => pushed.push([w, msg]));
  const tab = { id: 1, windowId: 9 };
  assert.equal(h.toolbarTint(tab, url, '#cc0033'), false);
  const show = () => h.show({ windowId: 9, itemId: 'a', url });
  assert.equal((await show()).tabId, 1);
  h.pageColor(1, '#ffffff');
  assert.equal(h.toolbarTint({ ...tab, incognito: true }, url, '#cc0033'), false);
  assert.equal(h.toolbarTint({ ...tab, windowId: 8 }, url, '#cc0033'), false);
  assert.equal(h.toolbarTint(tab, 'about:blank', '#cc0033'), false);
  assert.equal(h.toolbarTint(tab, url, '#FFF'), false);
  assert.equal(h.toolbarTint(tab, url, '#cc0033'), true);
  assert.equal(h.toolbarTint(tab, url, null), true);
  assert.deepEqual(pushed, ['#cc0033', null].map(color => [9, { type: 'toolbarTint', itemId: 'a', tabId: 1, url, color }]));
  assert.deepEqual(await show(), { tabId: 1, created: false, color: '#ffffff' });
});

test('where a page can go is said for hosted item tabs, again as its item is shown, not known said as it can', async () => {
  const url = 'https://a.example/';
  const f = fakeTabs([{ id: 1, windowId: 9, url, active: true }]);
  const pushed: unknown[] = [];
  const h = createHostedTabs(() => f.api, undefined, (w, msg) => pushed.push([w, msg]));
  const tabs = createTabHistories<{ id?: number, windowId?: number, incognito?: boolean }>((tab, at, ends) => h.pageHistory(tab, at, ends));
  const tab = { id: 1, windowId: 9 }, seen = { key: 'k1', length: 1, index: 0, entries: 1, how: 'push' };
  assert.equal(tabs.said(tab, url, seen), false, 'not an item yet: kept, not said');
  await h.show({ windowId: 9, itemId: 'a', url });
  assert.equal(tabs.shown(tab), true);
  assert.equal(tabs.said({ ...tab, incognito: true }, url, seen), false);
  assert.equal(tabs.said(tab, 'about:blank', seen), false);
  for (const bad of [null, {}, { ...seen, key: '' }, { ...seen, length: 0 }, { ...seen, index: 1 }, { ...seen, how: 'x' }]) assert.equal(tabs.said(tab, url, bad), false);
  assert.equal(tabs.said(tab, url, { ...seen, key: 'k9', length: 4, how: 'traverse' }), true);
  const say = (back: boolean, forward: boolean) => [9, { type: 'pageHistory', itemId: 'a', tabId: 1, url, back, forward }];
  assert.deepEqual(pushed, [say(false, false), say(true, true)]);
  tabs.removed(1);
  assert.equal(tabs.shown(tab), false);
});

test('pageColor: at most 500 tabs\' kept, the oldest said first gone', async () => {
  const list = Array.from({ length: 502 }, (_, i) => ({ id: i + 1, windowId: 9, url: `https://p${i}.example/`, active: i === 0 }));
  const f = fakeTabs(list);
  const h = createHostedTabs(() => f.api);
  for (const t of list) await h.show({ windowId: 9, itemId: `t-${String(t.id).padStart(4, '0')}`, url: t.url });
  for (const t of list) assert.equal(h.pageColor(t.id, '#010203'), true);
  assert.equal('color' in (await h.show({ windowId: 9, itemId: 't-0001', url: list[0].url })), false, 'the first said: gone');
  assert.equal('color' in (await h.show({ windowId: 9, itemId: 't-0002', url: list[1].url })), false);
  assert.equal((await h.show({ windowId: 9, itemId: 't-0003', url: list[2].url }) as { color?: string }).color, '#010203');
});

test('toolbar screenshot keeps the visible page at capture size and rejects stale targets', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const data = 'data:image/jpeg;base64,QUJD';
  let duringCapture = () => {};
  const calls: unknown[] = [];
  const h = createHostedTabs(() => ({
    ...f.api,
    async captureVisibleTab(id, options) { calls.push([id, options]); duringCapture(); return data; },
  }), async () => { throw new Error('never shrink'); });
  const request = { windowId: 9, itemId: 't-aaaa', url: 'https://example.org/', screenshot: true, tabId: 100 };
  await h.show(request);
  assert.deepEqual(await h.picture({ ...request, url: 'https://other.org/' }), { data: null });
  assert.deepEqual(await h.picture({ ...request, tabId: 42 }), { data: null });
  assert.deepEqual(await h.picture(request), { data, screenshot: true });
  assert.deepEqual(calls, [[9, { format: 'jpeg', quality: 95 }]]);
  duringCapture = () => { f.tabs.get(100)!.active = false; };
  assert.deepEqual(await h.picture(request), { data: null });
  f.tabs.get(100)!.active = true;
  duringCapture = () => { f.tabs.get(100)!.url = 'https://other.org/'; };
  assert.deepEqual(await h.picture(request), { data: null });
});

// (Safari 27.3, 2026-12-25: a link opened over "This Connection Is Not Secure" only closed the warning.)
test('a tab sent on from under Safari\'s own warning: sent again once the warning has taken the first, a slow page left alone', async () => {
  const under = 'https://under.example/', wanted = 'https://next.example/';
  for (const [what, status, after, times] of [
    ['the warning took it', 'loading', { url: under, status: 'complete' }, 2],
    ['the page came', 'loading', { url: wanted, status: 'complete' }, 1],
    ['the page is slow', 'loading', { url: under, status: 'loading' }, 1],
    ['no warning', 'complete', { url: under, status: 'complete' }, 1],
  ] as const) {
    const f = fakeTabs([{ id: 1, windowId: 9, url: under, active: true }]);
    Object.assign(f.tabs.get(1)!, { status });
    const h = createHostedTabs(() => f.api);
    h.madeAtPage(9, under);
    await h.show({ windowId: 9, itemId: 't-aaaa', url: under });
    await h.navigate({ itemId: 't-aaaa', url: wanted });
    Object.assign(f.tabs.get(1)!, after);
    await elapse(520, 'past the time a page still loading has');
    assert.equal(f.calls.filter((c) => c.includes(wanted)).length, times, what);
  }
});

test('browserPage: Settings needs no open site and cannot open an arbitrary address', async () => {
  const f = fakeTabs([]), h = createHostedTabs(() => withMove(f)), w = fakeWindows(f, {});
  for (const url of ['https://example.com', 'chrome://settings/?text=x', 'file:///settings/', '']) {
    await assert.rejects(h.browserPage({ page: 'settings', url }, w), /not a settings page/);
  }
  assert.deepEqual(await h.browserPage({ page: 'settings', url: 'chrome://settings/' }, w), { windowId: 500 });
  assert.deepEqual(w.made, [{ type: 'popup', url: 'chrome://settings/', focused: true, width: 860, height: 680 }]);
});

// (The switch that lets Margin into private windows is on it: a private window's line, `private.allow`.)
test('browserPage: Margin\'s own page among the browser\'s extensions, at the address the app builds, and no other extension\'s', async () => {
  // Its id is its manifest key's, and the app's own word of it.
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const { key } = JSON.parse(read('extension/engines/chromium/manifest.json')) as { key: string };
  const id = [...createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
  assert.ok(read('app/engines/chromium/src/lib.rs').includes(`"${id}"`));
  assert.ok(read('app/platforms/macos/shell/ShellBrowsers.swift').includes('"\\($0)/?id=\\(ChromiumSetup.extensionId)"'), 'how the app builds it');
  const pages = [...read('app/engines/browsers/src/lib.rs').matchAll(/extensions: Some\("((?:chrome|edge|brave):[^"]+)"\)/g)].map((m) => m[1]!);
  assert.equal(pages.length, 3);
  const f = fakeTabs([]), h = createHostedTabs(() => withMove(f)), w = fakeWindows(f, {});
  for (const page of pages) {
    const url = `${page}/?id=${id}`, from = w.made.length;
    assert.equal(typeof (await h.browserPage({ page: 'settings', url }, w, id))?.windowId, 'number', url);
    assert.deepEqual(w.made.slice(from), [{ type: 'popup', url, focused: true, width: 860, height: 680 }]);
  }
  const other = 'abcdefghijklmnopabcdefghijklmnop', from = w.made.length;
  for (const url of [`chrome://extensions/?id=${other}`, `chrome://extensions/?id=${id}&x=1`, `chrome://extensions/shortcuts?id=${id}`, 'chrome://extensions/', 'chrome://extensions/?id=', `about:addons/?id=${id}`, `https://extensions/?id=${id}`]) {
    await assert.rejects(h.browserPage({ page: 'settings', url }, w, id), /not a settings page/, url);
  }
  for (const url of [`chrome://extensions/?id=${id}`, 'chrome://extensions/?id=undefined']) await assert.rejects(h.browserPage({ page: 'settings', url }, w), /not a settings page/, 'its own id not known');
  assert.equal(w.made.length, from);
});

test('Ask never wakes or activates a comparison tab, or uses unknown privacy or a changed URL', async () => {
  const f = fakeTabs([{ id: 1, windowId: 9, url: NEW_TAB, active: true }]);
  const h = createHostedTabs(() => f.api);
  const url = 'https://one.example/';
  await h.show({ windowId: 9, itemId: 't-aaaa', url });
  const tab = f.tabs.get(100)!;
  let visits = 0;
  const read = async () => ++visits;
  const ask = (front = false) => h.askPage('t-aaaa', url, front, read);
  f.calls.length = 0;
  assert.equal(await ask(), null);
  Object.assign(tab, { active: false, incognito: true });
  assert.equal(await ask(), null);
  Object.assign(tab, { incognito: false, discarded: true });
  assert.equal(await ask(), null);
  Object.assign(tab, { discarded: false });
  assert.equal(await ask(true), null);
  assert.equal(await ask(), 1);
  assert.equal(await h.askPage('t-aaaa', url, false, async () => { tab.url += 'moved'; return 5; }), null);
  assert.equal(await ask(), null);
  assert.equal(visits, 1);
  assert.deepEqual(f.calls, []);
});
