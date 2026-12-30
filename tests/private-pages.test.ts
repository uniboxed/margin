// The private pages Margin opens itself (⇧⌘N; extension/background/private-pages.ts), against a browser with private windows of
// its own (support/private-browser.ts): each in a private popup and never in a normal window, at its address only once its blank
// page is there, said whole to Margin.app and to nobody else, known again after a restart, closed when the app doesn't keep it
// or is gone. A private window the person opened themselves is never looked into.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPrivateGate } from '../extension/background/private-gate.ts';
import { createPrivatePages, linksAside } from '../extension/background/private-pages.ts';
import { opensFrom } from '../extension/content/new-tabs.ts';
import { privateBrowser } from './support/private-browser.ts';
import { elapse, until, untilOr } from './support/wait.ts';

const SECRET = 'https://secret.example/?q=surprise';
const PLACE = { left: 100, top: 60, width: 900, height: 700 };
const FAST = { tell: 5, blank: 300, look: 10, settled: 30, make: 120, offer: 80, alone: 80, back: 10 };

function world(options: Parameters<typeof privateBrowser>[0] = {}, timing: object = FAST, b = privateBrowser(options), saysOpener = true) {
  const said: { windowId: number | null, msg: any }[] = [];
  const link = { on: true };
  const gate = createPrivateGate(b.chrome);
  const pages = createPrivatePages({ gate, push: (windowId, msg) => { if (link.on) said.push({ windowId, msg }); return link.on; }, linked: () => link.on, saysOpener, timing });
  pages.listen();
  const of = (type: string) => said.filter((s) => s.msg.type === type).map((s) => s.msg);
  const called = (name: string) => b.calls.filter((c) => c.name === name);
  return { b, gate, pages, said, link, of, called, last: (id: string) => of('privatePage').filter((m) => m.id === id).at(-1) };
}
type World = ReturnType<typeof world>;
const open = async (w: World, id: string, more: object = {}) => {
  const answer = await w.pages.open({ id, ...PLACE, ...more }) as { windowId: number, tabId: number };
  assert.ok(Number.isInteger(answer.tabId), JSON.stringify(answer));
  return answer;
};
const settledAt = (w: World, id: string, url: string) => until(() => { const m = w.last(id); return m?.url === url && m.loading === false && m; }, { what: `${id} at its address` });

test('one asked for: a private popup at its place, blank first, its address only once that page is there', async () => {
  const w = world();
  const answer = await w.pages.open({ id: 'private-1', url: SECRET, ...PLACE });
  const [made] = w.called('windows.create');
  assert.deepEqual(made.args, [{ incognito: true, type: 'popup', focused: true, url: 'about:blank', ...PLACE }]);
  assert.equal(w.called('windows.create').length, 1);
  const { windowId, tabId } = answer as { windowId: number, tabId: number };
  assert.deepEqual(answer, { windowId, tabId, ...PLACE });
  assert.deepEqual(w.called('tabs.update').map((c) => c.args), [[tabId, { url: SECRET }]]);
  assert.equal(w.b.tabs.get(tabId)!.url, SECRET, 'given before its blank page was there, the browser would have lost it');
  assert.equal(w.b.windows.get(windowId)!.incognito, true);
  // With no address: the browser's blank page, and nothing asked of it.
  const w2 = world();
  await open(w2, 'private-1');
  assert.equal(w2.called('tabs.update').length, 0);
});

test('a blank page that never says it\'s there: gone from after the wait, not for ever', async () => {
  const w = world({ loadMs: 5000 });
  const started = Date.now();
  await open(w, 'private-1', { url: SECRET });
  assert.ok(Date.now() - started >= FAST.blank - 5);
  assert.equal(w.called('tabs.update').length, 1);
});

test('not let into private windows: said before any window is made', async () => {
  const w = world({ access: false });
  assert.deepEqual(await w.pages.open({ id: 'private-1', url: SECRET, ...PLACE }), { why: 'notAllowed' });
  assert.deepEqual(w.b.calls, []);
});

test('whether it\'s let in, not said by the browser: no window made, and never called not let in', async () => {
  const w = world();
  await w.gate.ready();
  w.b.chrome.extension!.isAllowedIncognitoAccess = async () => { throw new Error('lost'); };
  assert.deepEqual(await w.pages.open({ id: 'private-1', url: SECRET, ...PLACE }), { why: 'failed' });
  assert.deepEqual(w.b.calls, []);
  w.b.chrome.extension!.isAllowedIncognitoAccess = async () => true;
  await open(w, 'private-1', { url: SECRET });
});

test('an empty answer, or none at all: a window was made and can\'t be seen; never another one', async () => {
  for (const answer of [null, new Promise(() => {})]) {
    const w = world();
    w.b.state.create = () => answer;
    assert.deepEqual(await w.pages.open({ id: 'private-1', url: SECRET, ...PLACE }), { unknown: true });
    assert.equal(w.called('windows.create').length, 1);
    assert.equal(w.called('tabs.update').length, 0);
    assert.deepEqual(w.b.session, {}, 'nothing kept of it');
  }
  // One that comes after all, the app having given it up: closed.
  const w = world();
  w.b.state.create = () => { const win = w.b.addWindow({ incognito: true, type: 'popup' }); return elapse(FAST.make + 60, 'a browser slow to answer').then(() => ({ ...win })); };
  assert.deepEqual(await w.pages.open({ id: 'private-1', ...PLACE }), { unknown: true });
  assert.ok(await untilOr(() => w.called('windows.remove').length === 1));
});

test('a window or tab that isn\'t private: closed before it has an address', async () => {
  for (const [window, tab] of [[false, false], [undefined, undefined], [true, false], [true, undefined]] as const) {
    const w = world();
    w.b.state.create = () => {
      const win = w.b.addWindow({ type: 'popup', incognito: false });
      const its = w.b.addTab(win.id, { url: 'about:blank' });
      return { ...win, incognito: window, tabs: [{ id: its.id, windowId: win.id, url: 'about:blank', incognito: tab }] };
    };
    assert.deepEqual(await w.pages.open({ id: 'private-1', url: SECRET, ...PLACE }), { why: 'off' }, `${window}, ${tab}`);
    assert.equal(w.called('tabs.update').length, 0);
    assert.equal(w.called('windows.create').length, 1, 'and no other in its place');
    assert.ok(await untilOr(() => ![...w.b.windows.values()].some((x) => x.type === 'popup')), 'closed');
  }
});

test('an error: a word of ours, never the address in it, never a normal window after it', async () => {
  const says: [string, string][] = [
    ['Incognito mode is disabled.', 'off'], [`Cannot open URL "${SECRET}" in an incognito window.`, 'address'],
    ['Extension does not have permission for incognito mode', 'notAllowed'], [`Something about ${SECRET}`, 'failed'],
  ];
  for (const [error, why] of says) {
    const w = world();
    w.b.state.create = () => { throw new Error(error); };
    const answer = await w.pages.open({ id: 'private-1', url: SECRET, ...PLACE });
    assert.deepEqual(answer, { why }, error);
    assert.equal(w.called('windows.create').length, 1);
  }
  // A place the browser refuses: once more without it, private all the same.
  const w = world();
  w.b.state.create = (props) => { if ('left' in props) throw new Error('Invalid value for bounds. Bounds must be at least 50% within visible screen space.'); return undefined; };
  const answer = await w.pages.open({ id: 'private-1', url: SECRET, ...PLACE }) as any;
  assert.deepEqual([answer.left, answer.top], [10, 20], 'where the browser put it');
  assert.deepEqual(w.called('windows.create').map((c) => c.args[0].incognito), [true, true]);
  const never = world();
  never.b.state.create = () => { throw new Error('Invalid value for bounds.'); };
  assert.deepEqual(await never.pages.open({ id: 'private-1', ...PLACE }), { why: 'failed' });
  assert.equal(never.called('windows.create').length, 2);
});

test('its address refused as it goes there: the popup closes, and nothing is kept of it', async () => {
  const w = world();
  const real = w.b.chrome.tabs.update;
  w.b.chrome.tabs.update = async () => { throw new Error(`Cannot open URL "${SECRET}"`); };
  assert.deepEqual(await w.pages.open({ id: 'private-1', url: SECRET, ...PLACE }), { why: 'address' });
  w.b.chrome.tabs.update = real;
  assert.ok(await untilOr(() => w.b.windows.size === 0));
  assert.deepEqual(w.b.session, {});
  assert.deepEqual(w.said, []);
});

test('only a web address and an id of Margin\'s: anything else refused before the browser is asked', async () => {
  const w = world();
  for (const url of ['chrome://settings', 'file:///etc/hosts', 'javascript:alert(1)', 7, `https://long.example/${'x'.repeat(9000)}`]) {
    assert.deepEqual(await w.pages.open({ id: 'private-1', url, ...PLACE }), { why: 'address' }, String(url).slice(0, 30));
  }
  for (const id of [undefined, 7, '', 't-item', 'private-', 'private-1 2', `private-${'1'.repeat(80)}`]) assert.deepEqual(await w.pages.open({ id, ...PLACE }), { why: 'failed' }, String(id));
  assert.deepEqual(w.b.calls, []);
});

test('asked twice for one page: one window, both answered with it', async () => {
  const w = world();
  const [a, b] = await Promise.all([open(w, 'private-1', { url: SECRET }), open(w, 'private-1', { url: SECRET })]);
  assert.deepEqual(a, b);
  assert.deepEqual(await open(w, 'private-1'), a, 'and there already');
  assert.equal(w.called('windows.create').length, 1);
});

test('what\'s said of a page: whole each time, its changes together, one in 50 ms at most', async () => {
  const w = world({}, { blank: 300, look: 10 }); // (its own 50 ms)
  const { windowId, tabId } = await open(w, 'private-1', { url: SECRET });
  const m = await settledAt(w, 'private-1', SECRET);
  assert.deepEqual(m, { type: 'privatePage', id: 'private-1', windowId, tabId, url: SECRET, title: `Title of ${SECRET}`, icon: '', loading: false, audible: false, muted: false, back: false, forward: false });
  assert.ok(w.said.every((s) => s.windowId === windowId));
  const before = w.of('privatePage').length, at = Date.now();
  const tab = w.b.tabs.get(tabId)!;
  while (Date.now() - at < 180) {
    w.b.change(tab, { title: `Now ${Date.now()}` });
    w.b.change(tab, { audible: !tab.audible });
    await elapse(4, 'a page that changes all the time');
  }
  const sent = w.of('privatePage').slice(before);
  assert.ok(sent.length >= 1 && sent.length <= 5, `${sent.length} in 180 ms`);
  assert.ok(sent.every((s) => Object.keys(s).length === Object.keys(m).length), 'each one whole');
  // The same again: nothing said.
  await elapse(120, 'the last change said');
  const count = w.of('privatePage').length;
  w.b.change(tab, { title: tab.title });
  await elapse(120, 'a negative check: nothing new to say');
  assert.equal(w.of('privatePage').length, count);
});

test('its icon: only a picture the browser gave already, 64 KB at most; no address of a page that isn\'t a web page\'s', async () => {
  const w = world();
  const { tabId } = await open(w, 'private-1', { url: SECRET });
  await settledAt(w, 'private-1', SECRET);
  const tab = w.b.tabs.get(tabId)!;
  const icon = 'data:image/png;base64,AAAA';
  for (const [given, want] of [[icon, icon], ['https://secret.example/favicon.ico', ''], [`data:image/png;base64,${'A'.repeat(70_000)}`, ''], ['data:text/html,x', '']] as const) {
    w.b.change(tab, { favIconUrl: given, title: `With ${given.slice(0, 20)}` });
    const m = await until(() => { const x = w.last('private-1'); return x.title.startsWith(`With ${given.slice(0, 20)}`) && x; });
    assert.equal(m.icon, want, given.slice(0, 30));
  }
  assert.deepEqual(w.b.fetched, []);
  w.b.change(tab, { url: 'chrome://settings/', title: 'Settings', favIconUrl: icon });
  const m = await until(() => w.last('private-1').url === '' && w.last('private-1'));
  assert.deepEqual([m.title, m.icon], ['', '']);
});

test('Back and Forward: as its history has it, and never back to the blank page it was made at', async () => {
  const w = world();
  const { tabId } = await open(w, 'private-1', { url: 'https://a.example/' });
  const ends = async (url: string, back: boolean, forward: boolean) => {
    const m = await until(() => { const x = w.last('private-1'); return x?.url === url && !x.loading && x.back === back && x.forward === forward && x; }, { what: `${url}: back ${back}, forward ${forward} (${JSON.stringify(w.last('private-1'))})` });
    return m;
  };
  await ends('https://a.example/', false, false);
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'back' }), { done: false }, 'the blank page is before it');
  w.b.goes(tabId, 'https://b.example/');
  await ends('https://b.example/', true, false);
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'forward' }), { done: false });
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'back' }), { done: true });
  await ends('https://a.example/', false, true);
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'forward' }), { done: true });
  await ends('https://b.example/', true, false);
  // A page's own same-page step, and one gone to from the middle.
  w.b.goes(tabId, 'https://b.example/two', { same: true });
  await ends('https://b.example/two', true, false);
  await w.pages.act({ id: 'private-1', do: 'back' });
  await ends('https://b.example/', true, true);
  w.b.goes(tabId, 'https://c.example/');
  await ends('https://c.example/', true, false);
  // The browser's own Back finds none, as nobody clicked in the page before: gone to by the page's own history, there and back.
  // Never where there is none, which would be the blank page.
  w.b.state.skips = true;
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'back' }), { done: true });
  await ends('https://b.example/', true, true);
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'forward' }), { done: true });
  await ends('https://c.example/', true, false);
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'forward' }), { done: false });
  for (const at of ['https://b.example/', 'https://a.example/']) { await w.pages.act({ id: 'private-1', do: 'back' }); await ends(at, at !== 'https://a.example/', true); }
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'back' }), { done: false });
  assert.equal(w.b.tabs.get(tabId)!.url, 'https://a.example/');
  // Not told (an older browser): not known, but for the first page.
  const old = world();
  old.b.state.look = (tab) => ({ doc: tab.doc, key: null, index: 0, entries: 1, length: tab.entries.length, how: null });
  const page = await open(old, 'private-1', { url: 'https://a.example/' });
  const first = await settledAt(old, 'private-1', 'https://a.example/');
  assert.deepEqual([first.back, first.forward], [false, null]);
  old.b.state.skips = true;
  old.b.goes(page.tabId, 'https://b.example/');
  await until(() => { const m = old.last('private-1'); return m.url === 'https://b.example/' && m.back === null && m.forward === null; });
  assert.deepEqual(await old.pages.act({ id: 'private-1', do: 'back' }), { done: false }, 'not known, and the browser says no: left at that');
});

test('Back and Forward where the browser keeps the pages left, as Safari does: known on the first page, after Back and after Forward', async () => {
  const w = world();
  w.b.state.keeps = true;
  const { tabId } = await open(w, 'private-1', { url: 'https://a.example/' });
  const ends = (url: string, back: boolean, forward: boolean) => until(() => { const x = w.last('private-1'); return x?.url === url && !x.loading && x.back === back && x.forward === forward && x; }, { what: `${url}: back ${back}, forward ${forward} (${JSON.stringify(w.last('private-1'))})` });
  await ends('https://a.example/', false, false);
  w.b.goes(tabId, 'https://b.example/');
  await ends('https://b.example/', true, false);
  await w.pages.act({ id: 'private-1', do: 'back' });
  await ends('https://a.example/', false, true);
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'forward' }), { done: true });
  await ends('https://b.example/', true, false);
  // Within a site, and on from a page come back to.
  w.b.goes(tabId, 'https://b.example/two');
  await ends('https://b.example/two', true, false);
  await w.pages.act({ id: 'private-1', do: 'back' });
  await ends('https://b.example/', true, true);
  await w.pages.act({ id: 'private-1', do: 'back' });
  await ends('https://a.example/', false, true);
  w.b.goes(tabId, 'https://c.example/');
  await ends('https://c.example/', true, false);
  await w.pages.act({ id: 'private-1', do: 'back' });
  await ends('https://a.example/', false, true);
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'back' }), { done: false }, 'the blank page is before it');
});

test('what\'s asked of a page: only of Margin\'s own, each by the browser\'s own call', async () => {
  const w = world();
  const { windowId, tabId } = await open(w, 'private-1', { url: 'https://a.example/' });
  await settledAt(w, 'private-1', 'https://a.example/');
  const does = async (what: string, more: object = {}) => { const from = w.b.calls.length; const { done } = await w.pages.act({ id: 'private-1', do: what, ...more }); await elapse(5, 'the browser asked'); return [done, w.b.calls.slice(from).filter((c) => c.name !== 'scripting.executeScript' || c.args[0].func !== 'placeInHistory').map((c) => [c.name, ...c.args])]; };
  assert.deepEqual(await does('navigate', { url: SECRET }), [true, [['tabs.update', tabId, { url: SECRET }]]]);
  assert.deepEqual(await does('navigate', { url: 'chrome://settings' }), [false, []]);
  assert.deepEqual(await does('reload'), [true, [['tabs.reload', tabId]]]);
  assert.deepEqual((await does('stop') as any)[0], true);
  assert.deepEqual(await does('mute'), [true, [['tabs.update', tabId, { muted: true }]]]);
  assert.deepEqual(await does('unmute'), [true, [['tabs.update', tabId, { muted: false }]]]);
  assert.deepEqual(await does('focus'), [true, [['windows.update', windowId, { focused: true }]]]);
  assert.deepEqual(await does('eval'), [false, []]);
  assert.deepEqual(await w.pages.act({ id: 'private-9', do: 'reload' }), { done: false });
  assert.deepEqual(await does('close'), [true, [['windows.remove', windowId]]]);
  assert.ok(await untilOr(() => w.of('privateGone').length === 1));
  assert.deepEqual(w.of('privateGone'), [{ type: 'privateGone', id: 'private-1' }]);
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'reload' }), { done: false }, 'gone');
  assert.deepEqual(w.b.session, {}, 'and its mark with it');
});

test('a page that asks "Leave page?" keeps its window, and its row', async () => {
  const w = world();
  const { tabId } = await open(w, 'private-1', { url: SECRET });
  await settledAt(w, 'private-1', SECRET);
  w.b.state.asks = (id) => id === tabId;
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'close' }), { done: true });
  await elapse(40, 'a negative check: it stays');
  assert.deepEqual(w.of('privateGone'), []);
  w.b.change(w.b.tabs.get(tabId)!, { title: 'Still here' });
  assert.ok(await untilOr(() => w.last('private-1').title === 'Still here'), 'and is said of as before');
});

test('the ones the app keeps stay, every other window made here closes; the person\'s own private windows are left', async () => {
  const w = world();
  const theirs = w.b.addWindow({ incognito: true });
  w.b.addTab(theirs.id, { url: 'https://theirs.example/' });
  const a = await open(w, 'private-1', { url: 'https://a.example/' }), b = await open(w, 'private-2', { url: 'https://b.example/' });
  await settledAt(w, 'private-2', 'https://b.example/');
  assert.deepEqual(await w.pages.keep({ keep: ['private-1', 'private-7'] }), { ids: ['private-1'] });
  assert.ok(await untilOr(() => !w.b.windows.has(b.windowId)));
  assert.ok(w.b.windows.has(a.windowId) && w.b.windows.has(theirs.id));
  // One that asks first: not one that stays, and closed again the next time.
  w.b.state.asks = () => true;
  assert.deepEqual(await w.pages.keep({ keep: [] }), { ids: [] });
  assert.equal(w.b.session.marginPrivatePages.length, 1, 'still known to be one of Margin\'s');
  w.b.state.asks = null;
  assert.deepEqual(await w.pages.keep({}), { ids: [] });
  assert.ok(await untilOr(() => !w.b.windows.has(a.windowId)));
  assert.ok(w.b.windows.has(theirs.id));
  // One still being made as the app says it isn't to stay.
  const making = w.pages.open({ id: 'private-3', url: SECRET, ...PLACE });
  await elapse(1, 'the window asked for');
  assert.deepEqual(await w.pages.keep({ keep: [] }), { ids: [] });
  await making;
  assert.ok(await untilOr(() => ![...w.b.windows.values()].some((x) => x.type === 'popup')));
});

test('started again: its windows known by their marks alone, ids and window numbers, and said again', async () => {
  const w = world();
  const { windowId, tabId } = await open(w, 'private-1', { url: SECRET });
  await settledAt(w, 'private-1', SECRET);
  assert.deepEqual(w.b.session, { marginPrivatePages: [{ id: 'private-1', windowId, tabId }] }, 'all that\'s ever stored');
  assert.deepEqual(w.b.local, {});
  w.b.session.marginPrivatePages.push({ id: 'private-2', windowId: 5, tabId: 999_999 }, { id: 'nonsense', windowId, tabId });
  const normal = w.b.addWindow(), other = w.b.addTab(normal.id, { url: 'https://normal.example/' });
  w.b.session.marginPrivatePages.push({ id: 'private-4', windowId: normal.id, tabId: other.id });
  const again = world({}, FAST, w.b);
  const m = await until(() => again.last('private-1'));
  assert.deepEqual([m.url, m.windowId, m.tabId], [SECRET, windowId, tabId]);
  assert.deepEqual(await again.pages.keep({ keep: ['private-1', 'private-2', 'private-4'] }), { ids: ['private-1'] }, 'one that\'s gone, or isn\'t private, is none of them');
  assert.deepEqual(w.b.session, { marginPrivatePages: [{ id: 'private-1', windowId, tabId }] });
  assert.deepEqual(await open(again, 'private-1'), { windowId, tabId, ...PLACE });
});

test('the link gone for a while: Margin\'s own private popups close, nobody else\'s; back before that, they stay and are said again', async () => {
  const w = world();
  const theirs = w.b.addWindow({ incognito: true });
  w.b.addTab(theirs.id, { url: 'https://theirs.example/' });
  const { windowId } = await open(w, 'private-1', { url: SECRET });
  await settledAt(w, 'private-1', SECRET);
  w.link.on = false;
  w.pages.link('reconnecting');
  w.pages.link('off');
  await elapse(FAST.alone / 2, 'gone for less than the wait');
  w.link.on = true;
  const from = w.said.length;
  w.pages.link('linked');
  assert.ok(await untilOr(() => w.said.slice(from).some((s) => s.msg.type === 'privatePage' && s.msg.url === SECRET)), 'said again, whole');
  await elapse(FAST.alone * 2, 'a negative check: the wait was taken back');
  assert.ok(w.b.windows.has(windowId));
  assert.equal(w.called('alarms.create').length, w.called('alarms.clear').length);
  w.link.on = false;
  w.pages.link('off');
  assert.ok(await untilOr(() => !w.b.windows.has(windowId)));
  assert.ok(w.b.windows.has(theirs.id));
  // A worker unloaded meanwhile: the browser's alarm starts it again, and it closes them once its link had its chance.
  const w2 = world();
  const page = await open(w2, 'private-1', { url: SECRET });
  const again = world({}, { ...FAST, alone: 60_000 }, w2.b);
  w2.link.on = again.link.on = false;
  await w2.b.fire('onAlarm', { name: 'archive', scheduledTime: 1 });
  await elapse(40, 'a negative check: not this alarm');
  assert.ok(w2.b.windows.has(page.windowId));
  await w2.b.fire('onAlarm', { name: 'marginPrivateAlone', scheduledTime: 1 });
  assert.ok(await untilOr(() => !w2.b.windows.has(page.windowId)));
  // …and one started with no link at all waits as long itself.
  const w3 = world();
  const kept = await open(w3, 'private-1', { url: SECRET });
  const alone = { on: false };
  createPrivatePages({ gate: createPrivateGate(w3.b.chrome), push: () => false, linked: () => alone.on, timing: FAST }).listen();
  assert.ok(await untilOr(() => !w3.b.windows.has(kept.windowId)));
});

test('a link of a private page to a new tab or window: offered once, moved into a private popup with its page when the app takes it', async () => {
  const w = world();
  const { windowId, tabId } = await open(w, 'private-1', { url: 'https://a.example/' });
  const opens = (url: string, props: object = {}, target = true) => {
    const win = w.b.addWindow({ incognito: true });
    const tab = w.b.addTab(win.id, { url, openerTabId: tabId, ...props });
    if (target) void w.b.fire('navTarget', { sourceTabId: tabId, sourceFrameId: 0, tabId: tab.id, url, timeStamp: 1 });
    return tab;
  };
  const tab = opens(SECRET);
  assert.ok(await untilOr(() => w.of('privateOpened').length > 0));
  await elapse(20, 'a negative check: said by both events, offered once');
  assert.deepEqual(w.of('privateOpened'), [{ type: 'privateOpened', from: 'private-1', tabId: tab.id, url: SECRET }]);
  const entries = structuredClone(tab.entries);
  const answer = await w.pages.open({ id: 'private-2', tabId: tab.id, ...PLACE }) as any;
  assert.equal(answer.tabId, tab.id);
  assert.deepEqual(w.called('windows.create').at(-1)!.args, [{ incognito: true, type: 'popup', focused: true, tabId: tab.id, ...PLACE }]);
  assert.deepEqual(tab.entries, entries, 'its page kept: sent nowhere');
  assert.notEqual(answer.windowId, windowId);
  await settledAt(w, 'private-2', SECRET);
  // Firefox's: no opener's number, the event alone says it.
  const from = w.of('privateOpened').length;
  const other = opens('https://b.example/', { openerTabId: undefined });
  assert.ok(await untilOr(() => w.of('privateOpened').length === from + 1));
  assert.equal(w.of('privateOpened').at(-1).tabId, other.id);
  // Blank as it's made: no address said yet, and offered all the same.
  opens('about:blank');
  assert.ok(await untilOr(() => w.of('privateOpened').length === from + 2));
  assert.equal(w.of('privateOpened').at(-1).url, '');
  // No address as it's made (Chromium's), and one a moment later: said with it.
  const slow = w.b.addTab(w.b.addWindow({ incognito: true }).id, { url: '', openerTabId: tabId });
  slow.pendingUrl = 'https://slow.example/';
  assert.ok(await untilOr(() => w.of('privateOpened').length === from + 3));
  assert.deepEqual(w.of('privateOpened').at(-1), { type: 'privateOpened', from: 'private-1', tabId: slow.id, url: 'https://slow.example/' });
  // One made in its own popup (Safari's): that page's.
  const within = w.b.addTab(windowId, { url: 'https://c.example/' });
  assert.ok(await untilOr(() => w.of('privateOpened').length === from + 4));
  assert.deepEqual(w.of('privateOpened').at(-1), { type: 'privateOpened', from: 'private-1', tabId: within.id, url: 'https://c.example/' });
});

test('where the browser never says which page opened a tab (Safari): a link of Margin\'s own page says it first, and nobody else\'s is heard', async () => {
  const w = world({ scheme: 'safari-web-extension' }, FAST, undefined, false);
  // (The rest of the background hears of no private page's message: here a listener that would.)
  const heard: any[] = [];
  w.gate.api.runtime.onMessage.addListener(((m: any) => { heard.push(m); }) as any);
  const { tabId, windowId } = await open(w, 'private-1', { url: 'https://a.example/' });
  await settledAt(w, 'private-1', 'https://a.example/');
  const puts = w.called('scripting.executeScript').map((c) => c.args[0]).filter((i) => i.func === 'linksAside');
  assert.ok(puts.length > 0 && puts.every((i) => i.target.tabId === tabId && i.target.allFrames === true), JSON.stringify(puts));
  const says = (id: number, url: unknown, behind = false) => w.b.ask(id, 'privateLink', { url, behind });
  assert.deepEqual(await says(tabId, 'https://b.example/'), { ok: true, result: true });
  assert.deepEqual(await says(tabId, 'https://c.example/', true), { ok: true, result: true });
  assert.deepEqual(w.of('privateOpened'), [{ type: 'privateOpened', from: 'private-1', url: 'https://b.example/', behind: false }, { type: 'privateOpened', from: 'private-1', url: 'https://c.example/', behind: true }]);
  assert.ok(w.said.filter((s) => s.msg.type === 'privateOpened').every((s) => s.windowId === windowId));
  for (const url of ['javascript:alert(1)', 'file:///etc/hosts', undefined]) assert.deepEqual(await says(tabId, url), { ok: true, result: false }, String(url));
  const theirs = w.b.addTab(w.b.addWindow({ incognito: true }).id, { url: SECRET });
  assert.deepEqual(await says(theirs.id, SECRET), { ok: true, result: false });
  w.link.on = false;
  assert.deepEqual(await says(tabId, 'https://b.example/'), { ok: true, result: false }, 'nobody to take it: the page opens it itself');
  assert.equal(w.of('privateOpened').length, 2);
  assert.deepEqual(heard, []);
  assert.ok(!w.called('scripting.executeScript').some((c) => c.args[0].target.tabId === theirs.id), 'nothing runs in a page of the person\'s own');
  // Where the browser says it, nothing is put in the page.
  const other = world();
  await open(other, 'private-1', { url: 'https://a.example/' });
  await settledAt(other, 'private-1', 'https://a.example/');
  assert.ok(!other.called('scripting.executeScript').some((c) => c.args[0].func === 'linksAside'));
});

test('a link clicked in such a page: told of by the rules of a normal page\'s new tabs, and opened by the page if Margin doesn\'t take it', async () => {
  const link = (attrs: Record<string, string> = {}, href = 'https://b.example/') => ({ nodeType: 1, localName: 'a', href, hasAttribute: (n: string) => n === 'href' || n in attrs, getAttribute: (n: string) => attrs[n] ?? null });
  const page = (answer: any) => {
    const on: Record<string, (e: any) => void> = {}, sent: any[] = [], opened: any[] = [];
    const win = { addEventListener: (t: string, fn: any) => { assert.ok(!on[t], 'once'); on[t] = fn; }, open: (...a: any[]) => { opened.push(a); }, browser: { runtime: { sendMessage: async (m: any) => { sent.push(m); if (answer instanceof Error) throw answer; return answer; } } } };
    linksAside(win);
    linksAside(win);
    const click = (its: any, more: object = {}) => { const e = { type: 'click', button: 0, isTrusted: true, defaultPrevented: false, composedPath: () => [{ nodeType: 1, localName: 'b' }, its], preventDefault() { e.defaultPrevented = true; }, ...more }; const same = opensFrom({ ...e }); on[e.type]!(e); return [e.defaultPrevented, same]; };
    return { sent, opened, click };
  };
  const p = page({ ok: true, result: true });
  const cases: [any, object, boolean][] = [
    [link({ target: '_blank' }), {}, true], [link(), { metaKey: true }, true], [link(), { metaKey: true, shiftKey: true }, true], [link(), { type: 'auxclick', button: 1 }, true],
    [link(), {}, false], [link({ target: '_self' }), {}, false], [link({ target: '_blank', download: '' }), {}, false], [link({ target: '_blank' }, 'mailto:a@b.example'), {}, false],
    [link({ target: '_blank' }), { isTrusted: false }, false], [link({ target: '_blank' }), { defaultPrevented: true }, false], [link({ target: '_blank' }), { altKey: true }, false], [link(), { type: 'auxclick', button: 2 }, false],
  ];
  for (const [its, more, takes] of cases) {
    const count = p.sent.length, [, same] = p.click(its, more);
    assert.equal(p.sent.length > count, takes, JSON.stringify([its.getAttribute('target'), more]));
    assert.equal(!!same, takes, 'as a normal page\'s');
    if (takes) assert.equal(p.sent.at(-1).behind, !(same as any).active);
  }
  assert.deepEqual(p.sent[0], { type: 'privateLink', url: 'https://b.example/', behind: false });
  // A named window of the page's own, or one that's to know its opener: the browser's own way.
  const kept = p.sent.length;
  for (const attrs of [{ target: 'help' }, { target: '_blank', rel: 'opener' }] as Record<string, string>[]) assert.equal(p.click(link(attrs))[0], false);
  assert.equal(p.sent.length, kept);
  await elapse(5, 'taken');
  assert.deepEqual(p.opened, []);
  for (const answer of [{ ok: true, result: false }, undefined, new Error('gone')]) {
    const q = page(answer);
    assert.equal(q.click(link({ target: '_blank' }))[0], true);
    await elapse(5, 'not taken');
    assert.deepEqual(q.opened, [['https://b.example/', '_blank', 'noopener']]);
  }
});

test('never offered, never taken: a page of the browser\'s own, a tab of the person\'s private window, one the app is too late for', async () => {
  const w = world();
  const { tabId } = await open(w, 'private-1', { url: 'https://a.example/' });
  const theirs = w.b.addWindow({ incognito: true });
  const their = w.b.addTab(theirs.id, { url: SECRET });
  w.b.addTab(theirs.id, { url: 'https://secret.example/two', openerTabId: their.id });
  w.b.addTab(theirs.id, { url: 'chrome://settings/', openerTabId: tabId });
  w.b.addTab(theirs.id, { url: 'view-source:https://secret.example/', openerTabId: tabId });
  const normal = w.b.addTab(w.b.addWindow().id, { url: 'https://normal.example/', openerTabId: tabId });
  void w.b.fire('navTarget', { sourceTabId: tabId, sourceFrameId: 0, tabId: normal.id, url: 'https://normal.example/', timeStamp: 1 });
  await elapse(60, 'a negative check: none is offered');
  assert.deepEqual(w.of('privateOpened'), []);
  for (const id of [their.id, normal.id, 999_999]) assert.deepEqual(await w.pages.open({ id: 'private-2', tabId: id, ...PLACE }), { why: 'failed' });
  const late = w.b.addTab(theirs.id, { url: 'https://late.example/', openerTabId: tabId });
  assert.ok(await untilOr(() => w.of('privateOpened').length === 1));
  await elapse(FAST.offer + 30, 'the app says nothing in time');
  assert.deepEqual(await w.pages.open({ id: 'private-3', tabId: late.id, ...PLACE }), { why: 'failed' });
  assert.equal(w.b.tabs.get(late.id)!.windowId, theirs.id, 'left where it is');
  assert.equal(w.called('windows.create').length, 1);
  // Nothing of a page of theirs is said, whatever happens in it.
  w.b.goes(their.id, 'https://secret.example/three');
  w.b.change(their, { audible: true });
  await elapse(60, 'a negative check: nothing said');
  assert.ok(!JSON.stringify(w.said).includes('secret'));
});

// (The browser's Show as Tab, or its Merge All Windows: the page is the person's own from then on.)
test('its page moved out of its popup, by the browser\'s own menu: forgotten at once, and nothing of the window it went to is said', async () => {
  const w = world();
  const theirs = w.b.addWindow({ incognito: true });
  w.b.addTab(theirs.id, { url: 'https://theirs.example/' });
  const { windowId, tabId } = await open(w, 'private-1', { url: 'https://a.example/' });
  await settledAt(w, 'private-1', 'https://a.example/');
  const moves = (id: number, to: number) => {
    const tab = w.b.tabs.get(id)!, from = tab.windowId;
    tab.windowId = to;
    void w.b.fire('onAttached', id, { newWindowId: to, newPosition: 1 });
    w.b.dropWindow(from);
  };
  const from = w.said.length;
  moves(tabId, theirs.id);
  assert.ok(await untilOr(() => w.of('privateGone').length === 1));
  assert.deepEqual(w.of('privateGone'), [{ type: 'privateGone', id: 'private-1' }], 'its row goes, once');
  assert.deepEqual(w.b.session, {}, 'and its mark');
  // What the person opens beside it, and from it, and what it does there.
  w.b.addTab(theirs.id, { url: SECRET });
  w.b.addTab(theirs.id, { url: 'https://secret.example/two', openerTabId: tabId });
  w.b.goes(tabId, 'https://secret.example/three');
  await elapse(60, 'a negative check: nothing said of theirs');
  assert.deepEqual(w.said.slice(from).map((s) => s.msg.type), ['privateGone']);
  for (const what of ['navigate', 'reload', 'close']) assert.deepEqual(await w.pages.act({ id: 'private-1', do: what, url: SECRET }), { done: false }, what);
  assert.deepEqual(await w.pages.keep({ keep: [] }), { ids: [] });
  assert.ok(w.b.tabs.has(tabId) && !w.b.windows.has(windowId), 'theirs now: never closed');
  // Moved while this background wasn't running: known by its window as well as its tab.
  const w2 = world();
  const page = await open(w2, 'private-1', { url: 'https://a.example/' });
  await settledAt(w2, 'private-1', 'https://a.example/');
  const their = w2.b.addWindow({ incognito: true });
  w2.b.tabs.get(page.tabId)!.windowId = their.id;
  const again = world({}, FAST, w2.b);
  assert.deepEqual(await again.pages.keep({ keep: ['private-1'] }), { ids: [] });
  w2.b.addTab(their.id, { url: SECRET, openerTabId: page.tabId });
  await elapse(60, 'a negative check: nothing said of theirs');
  assert.deepEqual(again.said, []);
  assert.ok(w2.b.windows.has(their.id));
  assert.deepEqual(w2.b.session, {});
});

test('one the app says to forget, its window gone from the screen: followed no more, and never closed', async () => {
  const w = world();
  const { tabId, windowId } = await open(w, 'private-1', { url: 'https://a.example/' });
  await settledAt(w, 'private-1', 'https://a.example/');
  const from = w.said.length, asked = w.b.calls.length;
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'forget' }), { done: true });
  assert.deepEqual(w.b.session, {}, 'its mark goes');
  w.b.goes(tabId, SECRET);
  w.b.addTab(windowId, { url: 'https://secret.example/two', openerTabId: tabId });
  assert.deepEqual(await w.pages.keep({ keep: [] }), { ids: [] });
  await elapse(60, 'a negative check: nothing said or closed');
  assert.ok(w.said.slice(from).every((s) => s.msg.type === 'privateGone'), JSON.stringify(w.said.slice(from)));
  assert.ok(w.b.windows.has(windowId) && w.b.tabs.has(tabId));
  assert.deepEqual(w.b.calls.slice(asked).filter((c) => /remove/.test(c.name)), []);
  assert.deepEqual([await w.pages.act({ id: 'private-1', do: 'close' }), await w.pages.places()], [{ done: false }, []]);
});

test('where its popups are: Margin\'s own alone, one that asks before it closes too, never a private window of the person\'s', async () => {
  const w = world();
  const theirs = w.b.addWindow({ incognito: true, type: 'popup', left: 300, top: 200, width: 500, height: 400 });
  w.b.addTab(theirs.id, { url: SECRET });
  assert.deepEqual(await w.pages.places(), []);
  await open(w, 'private-1', { url: 'https://a.example/' });
  const { windowId } = await open(w, 'private-2', { url: 'https://b.example/' });
  Object.assign(w.b.windows.get(windowId)!, { left: 140, top: 90 }); // (where it is now)
  assert.deepEqual(await w.pages.places(), [PLACE, { ...PLACE, left: 140, top: 90 }]);
  // (A Margin that ended without its quit, and the next one: its marks tell.)
  w.b.state.asks = () => true;
  await w.pages.keep({ keep: [] });
  assert.equal((await world({}, FAST, w.b).pages.places()).length, 2);
});

test('its popup\'s only other tab, left there: the page closed is its own tab, not the window with that one', async () => {
  const w = world();
  const { windowId, tabId } = await open(w, 'private-1', { url: 'https://a.example/' });
  const other = w.b.addTab(windowId, { url: 'https://b.example/' });
  assert.deepEqual(await w.pages.act({ id: 'private-1', do: 'close' }), { done: true });
  assert.ok(await untilOr(() => !w.b.tabs.has(tabId)));
  assert.ok(w.b.tabs.has(other.id));
  assert.ok(await untilOr(() => w.of('privateGone').length === 1));
});

test('whatever the browser says: no private address in what\'s stored, logged or answered', async () => {
  const w = world();
  const { tabId } = await open(w, 'private-1', { url: SECRET });
  await settledAt(w, 'private-1', SECRET);
  const fails = async () => { throw new Error(`No access to ${SECRET}`); };
  Object.assign(w.b.chrome.tabs, { update: fails, goBack: fails, reload: fails });
  for (const what of ['navigate', 'back', 'reload', 'mute']) assert.deepEqual(await w.pages.act({ id: 'private-1', do: what, url: SECRET }), { done: false }, what);
  assert.ok(!JSON.stringify([w.b.session, w.b.local, w.b.calls.filter((c) => c.name.startsWith('storage')), w.b.lines]).includes('secret'));
  assert.ok(w.b.tabs.has(tabId));
});

test('its source: one place asks for a window, always as private', () => {
  const src = readFileSync(new URL('../extension/background/private-pages.ts', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const asks = src.match(/windows\.create\([^\n]*/g) ?? [];
  assert.equal(asks.length, 1);
  assert.match(asks[0], /, incognito: true \}\);$/, 'said last: nothing given with it changes that');
  assert.ok(!/tabs\.create/.test(src));
  assert.ok(!/fetch\(|console\.|\.note\(|appLog/.test(src), 'nothing fetched or logged');
});
