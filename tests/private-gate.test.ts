// Once the person allows Margin's add-on in private windows, the browser tells it of every private tab and window. The whole
// background (Chromium's build) in a browser with one (support/private-browser.ts), linked to a stand-in Margin.app: whatever
// happens in it, nothing of it is sent, stored, fetched or logged, and no window or tab is made or changed for it
// (extension/background/private-gate.ts). Each check has its normal twin, which shows that what is kept out would have come.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createPrivateGate } from '../extension/background/private-gate.ts';
import { startFakeApp } from './fake-app.ts';
import { privateBrowser, useBrowser } from './support/private-browser.ts';
import { elapse, until, untilOr } from './support/wait.ts';

const SECRET = 'https://secret.example/?q=surprise';
const ICON = 'data:image/png;base64,secretAAAA';
const b = privateBrowser();
useBrowser(b, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36');
const app = await startFakeApp();
Object.assign(b.session, { alive: true, since: 1, startWorkAt: Date.now(), appLinkKept: { port: app.port, token: app.token, key: app.key, pid: 42, browser: 'chrome' } });
// The person's own: a normal window with a page, a private one with another.
const normal = b.addWindow({ id: 1, focused: true }), page = b.addTab(1, { url: 'https://normal.example/', title: 'Normal' });
const hidden = b.addWindow({ id: 5, incognito: true }), secret = b.addTab(5, { url: SECRET, title: 'A secret title', favIconUrl: ICON });
// (A quick window of links from before this start, gone since; and a private page at its very address, alone in its window.)
const twin = b.addTab(b.addWindow({ incognito: true }).id, { url: 'https://same.example/' });
b.session.marginQuickWindows = [{ quickId: 'quick-5', url: 'https://same.example/', title: 'Open in Margin', asked: 'https://same.example/' }];
await elapse(30, 'both pages loaded');

await import('../extension/background.ts');
const { appLink } = await import('../extension/background/app-link.ts');
const { hostedTabs, privatePages, quickWindows } = await import('../extension/background/handlers.ts');
const hello = await app.next('hello');
const snapshot = await app.next('snapshot');
await elapse(300, 'what it says of the normal window as the link comes');
after(async () => { appLink.stop(); await app.close(); });

let reqs = 0;
/** Asked by Margin.app, over the link. */
async function asks(type: string, payload: Record<string, unknown> = {}): Promise<any> {
  const id = ++reqs;
  app.send({ k: 'req', id, epoch: hello!.epoch, windowId: null, type, payload });
  const reply = await app.next('reply', { test: (m) => m.id === id });
  return reply?.ok ? reply.result : reply;
}
const CHANGES = /^(windows|tabs)\.(create|update|remove|move|reload|goBack|goForward|sendMessage|captureVisibleTab|discard)$|^scripting\./;
const pushes = (from: number) => app.received.slice(from).filter((m) => m.k === 'push').map((m) => m.msg);
/** Runs `go`, then gives what came of it: to the app, asked of the browser, written, fetched and said in the console. */
async function came(go: () => unknown, ms = 90) {
  const at = [app.received.length, b.calls.length, b.fetched.length, b.lines.length, b.posted.length];
  await go();
  await elapse(ms, 'everything the background does about it');
  return {
    told: app.received.slice(at[0]).filter((m) => m.k !== 'tick' && m.k !== 'tock'), pushed: pushes(at[0]),
    asked: b.calls.slice(at[1]).filter((c) => CHANGES.test(c.name)), all: JSON.stringify([app.received.slice(at[0]), b.calls.slice(at[1]), b.fetched.slice(at[2]), b.lines.slice(at[3]), b.posted.slice(at[4])]),
  };
}
/** Nothing at all came of it. */
async function nothing(what: string, go: () => unknown, ms?: number) {
  const got = await came(go, ms);
  assert.deepEqual(got.pushed, [], `${what}: told to Margin.app`);
  assert.deepEqual(got.asked, [], `${what}: asked of the browser`);
  assert.ok(!/secret/i.test(got.all), `${what}: ${got.all.slice(0, 400)}`);
}
/** Margin.app hosts window 1, its page an item's. */
async function hosts() {
  const shown = await asks('hostShow', { windowId: 1, itemId: 't-normal', url: 'https://normal.example/' });
  return b.tabs.get(shown.tabId)!;
}

test('what it says of itself: let into private windows or not, and no private window in its list, only how many there are', async () => {
  assert.equal(hello!.privateAccess, true);
  assert.deepEqual(snapshot!.windows.map((w: any) => w.windowId), [1]);
  assert.deepEqual(await asks('privateAccess'), { allowed: true });
  const windows = await asks('hostWindows');
  assert.equal(windows.private, 2);
  assert.deepEqual(windows.privatePages, [], 'and where Margin\'s own are');
  assert.deepEqual(windows.windows.map((w: any) => w.windowId), [1]);
  assert.deepEqual(windows.others ?? [], []);
  assert.ok(!JSON.stringify(windows).includes('secret'));
  assert.equal(appLink.drawsWindow(1), true);
  assert.equal(appLink.drawsWindow(5), false, 'and Margin draws nothing there, of itself');
  assert.equal(appLink.drawn(5), false);
  // The app saying it does changes nothing, and its number isn't kept where pages read it.
  await nothing('drawn', () => app.send({ k: 'drawn', epoch: hello!.epoch, windowId: 5, on: true }));
  assert.equal(appLink.drawsWindow(5), false);
  assert.ok(!('5' in (b.local.appLink?.drawn ?? {})));
});

test('a private page starting is told Margin isn\'t there; every other word of it is answered with nothing', async () => {
  assert.deepEqual(await b.ask(secret.id, 'hello'), { ok: true, result: { private: true, tabId: null, windowId: null, instanceId: null, app: null, since: null } });
  assert.deepEqual(await b.ask(secret.id, 'newTabPage'), { ok: true, result: { app: false } });
  const words: [string, Record<string, unknown>][] = [
    ['gesture', { kind: 'swipe', state: 'start', progress: 1 }], ['openPeek', { url: SECRET, newTab: true }], ['downloadRequested', {}],
    ['mediaState', { playing: true, video: true, title: 'A secret title', artwork: 'https://secret.example/cover.png' }],
    ['pageLoading', { on: true, why: 'leaving' }], ['pageIcon', { href: 'https://secret.example/favicon.ico' }], ['pageColor', { color: '#112233' }],
    ['toolbarTint', { color: '#112233', url: SECRET }], ['pageHistory', { url: SECRET, key: 'k', length: 1, index: 0, entries: 1, how: 'push' }],
    ['hostedPage', { says: 'a'.repeat(32) }], ['opensTab', { active: true }], ['opensBehind', { url: SECRET }], ['cardKey', { key: 'close' }], ['quickKey', { key: 'expand', quickId: 'quick-1' }],
    ['pipChunk', { data: 'secret', itemId: 't-normal' }], ['pipState', { playing: true, title: 'A secret title' }], ['pageScale', { n: 1, scale: 0.5 }], ['mouseWheel', { on: true }],
    ['updateSettings', { patch: { secret: SECRET } }], ['goBack', {}], ['reload', {}], ['noticeAction', { notice: 'not-responding', action: 'reload', tabId: secret.id }], ['closeWindow', { windowId: 5 }],
    ['privatePage', { id: 'private-1', url: SECRET }], ['privateAct', { id: 'private-1', do: 'close' }], ['privatePages', { keep: [] }],
  ];
  for (const [type, payload] of words) {
    let answer: unknown;
    await nothing(type, async () => { answer = await b.ask(secret.id, type, payload); }, 25);
    assert.deepEqual(answer, { ok: true, result: null }, type);
  }
  // Their twins of a normal page are heard.
  const told = await came(async () => {
    await b.ask(page.id, 'gesture', { kind: 'swipe', state: 'start', progress: 1 });
    await b.ask(page.id, 'mediaState', { playing: true, title: 'Normal' });
    await b.ask(page.id, 'pageLoading', { on: true, why: 'leaving' });
  }, 300);
  for (const type of ['gesture', 'media', 'loading']) assert.ok(told.pushed.some((m) => m.type === type), `a normal page's ${type}`);
  // And only the app may ask what private-pages.ts does.
  for (const type of ['privatePage', 'privateAct', 'privatePages', 'privateAccess']) assert.equal((await b.ask(page.id, type, { id: 'private-1' })).ok, false, type);
});

test('a private tab made, loading, playing, in front, moved or closed: nothing leaves, nothing is asked', async () => {
  let its: ReturnType<typeof b.addTab>;
  await nothing('made', () => { its = b.addTab(5, { url: SECRET, openerTabId: page.id }); });
  await nothing('gone to a page', () => b.goes(its.id, 'https://secret.example/two', { title: 'Another secret' }));
  await nothing('playing', () => { b.change(its, { audible: true }); b.change(its, { mutedInfo: { muted: true } }); });
  await nothing('its icon', () => b.change(its, { favIconUrl: ICON }));
  await nothing('committed', () => b.fire('navCommitted', { tabId: its.id, frameId: 0, url: SECRET, timeStamp: 1 }));
  await nothing('its link', () => b.fire('navTarget', { sourceTabId: secret.id, sourceFrameId: 0, tabId: its.id, url: SECRET, timeStamp: 1 }));
  await nothing('in front', () => b.focus(5), 700);
  await nothing('moved', () => b.fire('onAttached', its.id, { newWindowId: 5, newPosition: 1 }));
  await nothing('a key\'s command there', () => b.fire('onCommand', 'next-tab', { ...b.tabs.get(its.id) }));
  await nothing('…with no tab named', () => b.fire('onCommand', 'next-tab'));
  await nothing('its place', () => b.fire('wBounds', { ...hidden }));
  await nothing('closed', () => b.dropTab(its.id));
  await nothing('a window of its own', () => { const w = b.addWindow({ incognito: true, type: 'popup' }); its = b.addTab(w.id, { url: SECRET }); });
  await nothing('…closed', () => b.dropWindow(its.windowId));
  const usual = await came(() => { const t = b.addTab(1, { url: 'https://normal.example/two', active: false }); b.change(t, { audible: true }); }, 300);
  assert.ok(usual.pushed.some((m) => m.type === 'media' && JSON.stringify(m).includes('normal.example/two')), 'a normal tab that plays is told');
  b.focus(1);
});

test('the keys in a private window: said as in none of Margin\'s, and a private page is never looked at for being in front', async () => {
  const got = await came(() => b.focus(5), 500);
  assert.ok(!got.all.includes('window 5'), 'not even its number');
  const back = await came(() => b.focus(1), 500);
  assert.ok(back.asked.every((c) => c.args[0] !== secret.id && c.args[0]?.target?.tabId !== secret.id));
});

test('Margin\'s own paths never open, move or change anything for a private tab', async () => {
  const item = await hosts();
  assert.ok(hostedTabs.itemOf(item.id), 'an item\'s page, in a window Margin hosts');
  await b.ask(item.id, 'pageHistory', { url: item.url, key: 'k', length: 1, index: 0, entries: 1, how: 'push' });
  b.focus(1);
  await elapse(400, 'the keys there, and what a page just shown is looked at for');
  // A page of the browser's own opened as a private page's (its source, view-source: Brave): never in a normal window over the item's.
  await nothing('view-source', () => { b.addTab(5, { url: `view-source:${SECRET}` }); }, 400);
  await nothing('settings', () => { b.addTab(5, { url: 'chrome://settings/' }); }, 400);
  // A private tab that names an item's page as its opener.
  await nothing('an item\'s link', () => { const t = b.addTab(5, { url: SECRET, openerTabId: item.id }); void b.fire('navTarget', { sourceTabId: item.id, sourceFrameId: 0, tabId: t.id, url: SECRET, timeStamp: 1 }); }, 300);
  await nothing('one that opens blank', () => { const t = b.addTab(5, { url: '', openerTabId: item.id }); b.goes(t.id, SECRET); }, 300);
  await nothing('a new tab', () => { const t = b.addTab(5, { url: 'chrome-extension://test/newtab/newtab.html' }); void b.ask(t.id, 'newTabPage'); }, 300);
  // The app's own asks, naming the private window, tab or address.
  for (const [type, payload] of [
    ['hostShow', { windowId: 5, itemId: 't-other', url: 'https://normal.example/x' }], ['closeWindow', { windowId: 5 }], ['closeWindow', { windowId: 5, keepTabs: true }],
    ['setWindowState', { windowId: 5, state: 'normal', land: false }], ['hostFocusWindow', { windowId: 5 }], ['hostAdoptTab', { tabId: secret.id, itemId: 't-stolen' }],
    ['goBack', { tabId: secret.id }], ['goForward', { tabId: secret.id }], ['reload', { tabId: secret.id }], ['stop', { tabId: secret.id }], ['reload', { windowId: 5 }],
    ['hostPageLayout', { windowId: 5 }], ['hostPicture', { windowId: 5, whole: true }], ['hostMedia', { itemId: 't-gone', tabId: secret.id, command: 'pause' }],
    ['hostPip', { itemId: 't-gone', tabId: secret.id, url: SECRET, command: 'start' }], ['noticeAction', { notice: 'not-responding', action: 'reload', tabId: secret.id }],
  ] as [string, Record<string, unknown>][]) {
    const got = await came(() => asks(type, payload), 20);
    assert.ok(!got.asked.some((c) => [secret.id, 5].includes(c.args[0]) || c.args[0]?.target?.tabId === secret.id || c.args[0]?.windowId === 5 || c.args[1]?.windowId === 5), `${type}: ${JSON.stringify(got.asked)}`);
  }
  assert.equal(b.tabs.get(secret.id)!.url, SECRET, 'as it was');
  assert.equal(b.tabs.get(secret.id)!.windowId, 5);
  // An item whose page is open nowhere but in a private window: that one isn't taken for it by its address.
  await asks('hostMedia', { itemId: 't-same', url: SECRET, command: 'pause' });
  assert.equal(hostedTabs.itemOf(secret.id), null);
  // The twin: an item's own link is told.
  const usual = await came(() => { const t = b.addTab(1, { url: 'https://normal.example/link', openerTabId: item.id }); void b.fire('navTarget', { sourceTabId: item.id, sourceFrameId: 0, tabId: t.id, url: 'https://normal.example/link', timeStamp: 1 }); }, 300);
  assert.ok(usual.pushed.some((m) => m.type === 'hostTabOpened'), 'a normal page\'s new tab');
});

test('a quick window at the same address as a private page: the private one is never found again as it', async () => {
  assert.equal(await quickWindows.quickOfTab(twin.id), null);
  assert.deepEqual([...quickWindows.all().keys()], [], 'the one from before isn\'t taken to be that page');
  const quick = await asks('hostQuickWindow', { quickId: 'quick-1', url: 'https://quick.example/', left: 1, top: 1, width: 500, height: 500 });
  assert.ok(Number.isInteger(quick.windowId));
  // (Its page's change is told; a private page's in a window of its own isn't, whatever it says it is.)
  const usual = await came(() => b.goes(quick.tabId, 'https://quick.example/two'));
  assert.ok(usual.pushed.some((m) => m.type === 'quickPage'));
  await nothing('a private page that says it\'s one', () => b.ask(secret.id, 'quickKey', { key: 'expand', quickId: 'quick-9' }));
  assert.ok(!JSON.stringify(b.session).includes('secret'));
  await asks('hostQuickClose', { quickId: 'quick-1' });
});

test('Margin\'s own private pages are told by private-pages.ts alone, over the link, and today\'s private window still opens', async () => {
  const at = app.received.length;
  const made = await asks('privatePage', { id: 'private-1', url: SECRET, left: 10, top: 10, width: 800, height: 600 });
  assert.equal(b.windows.get(made.windowId)!.incognito, true);
  const said = await until(() => pushes(at).find((m) => m.type === 'privatePage' && m.url === SECRET && !m.loading && m.title));
  assert.equal(said.id, 'private-1');
  await b.ask(made.tabId, 'mediaState', { playing: true, title: 'A secret title' });
  b.change(b.tabs.get(made.tabId)!, { audible: true });
  await until(() => pushes(at).some((m) => m.type === 'privatePage' && m.audible));
  await elapse(100, 'a negative check: nothing else says anything of it');
  assert.deepEqual([...new Set(pushes(at).map((m) => m.type))], ['privatePage']);
  const windows = app.received.slice(at).filter((m) => m.k === 'windows');
  assert.ok(!JSON.stringify(windows).includes(`"windowId":${made.windowId}`));
  assert.ok(privatePages.any());
  assert.deepEqual(await asks('privatePages', { keep: [] }), { ids: [] });
  await until(() => pushes(at).some((m) => m.type === 'privateGone' && m.id === 'private-1'));
  const from = b.calls.length;
  assert.deepEqual(await asks('hostPrivateWindow', { url: SECRET, left: 10, top: 10, width: 800, height: 600 }), { made: true });
  assert.deepEqual(b.calls.slice(from).filter((c) => c.name === 'windows.create').map((c) => [c.args[0].incognito, c.args[0].type]), [[true, 'normal']]);
  await nothing('that window\'s page', () => { const w = [...b.windows.keys()].at(-1)!; b.goes([...b.tabs.values()].find((t) => t.windowId === w)!.id, 'https://secret.example/after'); });
});

test('after all of that: nothing private stored, fetched or in a line of the log', () => {
  for (const [what, all] of [['storage.local', b.local], ['storage.session', b.session], ['written', b.calls.filter((c) => c.name.startsWith('storage'))], ['fetched', b.fetched], ['the console', b.lines], ['Margin.app\'s log', b.posted]] as const) {
    assert.ok(!/secret/i.test(JSON.stringify(all)), what);
  }
  assert.ok(b.lines.length + b.posted.length > 0, 'something was logged');
});

test('a page in a private window: Margin\'s part of it doesn\'t start, no word sent, nothing listened to', async () => {
  const { startCore } = await import('../extension/content/core.ts');
  const heard: string[] = [];
  const was = { chrome: globalThis.chrome, location: globalThis.location, Margin: globalThis.Margin };
  Object.assign(globalThis, {
    location: { href: SECRET }, Margin: {},
    chrome: { extension: { inIncognitoContext: true }, runtime: { id: 'test', getURL: () => 'chrome-extension://test/', sendMessage: (m: any) => { heard.push(m.type); }, onMessage: { addListener: () => { heard.push('listens'); } } } },
  });
  try {
    assert.equal(startCore(), false);
    assert.deepEqual([heard, globalThis.Margin], [[], {}]);
  } finally {
    Object.assign(globalThis, was);
  }
  // Where the browser doesn't tell a page: the background's hello does (`private`, above), and from then on the page is apart.
  const src = readFileSync(new URL('../extension/content/core.ts', import.meta.url), 'utf8');
  assert.match(src, /const appUi = \(\) => !apart && /);
  assert.match(src, /return !dormant && !apart && /);
  assert.match(src, /if \(!api\.runtime\?\.id \|\| dormant \|\| apart\) return;/);
  for (const engine of ['chromium', 'gecko']) assert.match(readFileSync(new URL(`../extension/engines/${engine}/new-tabs-page.ts`, import.meta.url), 'utf8'), /if \(!win\.marginNewTabs && ![a-z.?]+\.extension\?\.inIncognitoContext/, engine);
});

// ---- the gate itself -----------------------------------------------------------------------------------------------------

test('an event that gives only a number, of a tab nobody told of yet: heard once it\'s known what it is, in the order they came', async () => {
  const c = privateBrowser();
  const w = c.addWindow(), one = c.addTab(w.id, { url: 'https://a.example/' }), p = c.addWindow({ incognito: true }), two = c.addTab(p.id, { url: SECRET });
  const gate = createPrivateGate(c.chrome);
  const heard: unknown[] = [];
  gate.api.tabs.onActivated.addListener((info) => { heard.push(['front', info.tabId]); });
  gate.api.tabs.onRemoved.addListener((id) => { heard.push(['gone', id]); });
  gate.api.windows.onFocusChanged.addListener((id) => { heard.push(['keys', id]); });
  // (Before its first look has ended.)
  void c.fire('onActivated', { tabId: two.id, windowId: p.id });
  void c.fire('onActivated', { tabId: one.id, windowId: w.id });
  void c.fire('onFocusChanged', p.id);
  void c.fire('onFocusChanged', w.id);
  void c.fire('onRemoved', two.id, { windowId: p.id, isWindowClosing: false });
  assert.deepEqual(heard, []);
  await untilOr(() => heard.length === 3);
  await elapse(20, 'a negative check: no more of them');
  assert.deepEqual(heard, [['front', one.id], ['keys', -1], ['keys', w.id]]);
  // Known: at once.
  void c.fire('onActivated', { tabId: one.id, windowId: w.id });
  assert.equal(heard.length, 4);
});

test('not let into private windows, nothing waits, and no call is changed', async () => {
  const c = privateBrowser({ access: false });
  const w = c.addWindow(), one = c.addTab(w.id, { url: 'https://a.example/' });
  const gate = createPrivateGate(c.chrome);
  await gate.ready();
  assert.equal(gate.access(), false);
  assert.equal(await gate.count(), 0);
  let heard = 0;
  const fn = () => { heard++; };
  gate.api.tabs.onActivated.addListener(fn);
  void c.fire('onActivated', { tabId: 777, windowId: 778 });
  assert.equal(heard, 1);
  gate.api.tabs.onActivated.removeListener(fn);
  void c.fire('onActivated', { tabId: 777, windowId: 778 });
  assert.equal(heard, 1, 'and taken off again');
  assert.equal((await gate.api.tabs.get(one.id)).url, 'https://a.example/');
  assert.equal((gate.api.tabs as any).nothing, undefined);
  assert.equal('move' in gate.api.tabs, true);
  // A browser that says nothing of it (none does today): the same.
  const none = privateBrowser({ more: { extension: undefined } });
  assert.equal(createPrivateGate(none.chrome).access(), false);
});

test('whether it\'s let in, when the browser\'s answer is lost or late: not known, never "not let in"', async () => {
  for (const [what, answers] of [['none comes', () => new Promise(() => {})], ['an error', async () => { throw new Error('lost'); }], ['an empty one', async () => undefined]] as const) {
    const c = privateBrowser({ more: { extension: { isAllowedIncognitoAccess: answers } } });
    const p = c.addWindow({ incognito: true }), two = c.addTab(p.id, { url: SECRET });
    const gate = createPrivateGate(c.chrome);
    await gate.ready();
    assert.equal(gate.access(), null, what);
    assert.equal(await gate.askAccess(), null, what);
    // And every tab is looked at till then: a private one is left out all the same.
    assert.equal(await gate.count(), 1, what);
    await assert.rejects(Promise.resolve(gate.api.tabs.get(two.id)), /private/, what);
  }
  // Late: known once it's there.
  let says!: (yes: boolean) => void;
  const c = privateBrowser({ more: { extension: { isAllowedIncognitoAccess: () => new Promise((done) => { says = done; }) } } });
  const gate = createPrivateGate(c.chrome);
  await gate.ready();
  assert.equal(gate.access(), null);
  says(true);
  await elapse(1, 'the answer after all');
  assert.equal(gate.access(), true);
});

test('its calls: a private tab or window isn\'t there, before the browser is asked', async () => {
  const c = privateBrowser();
  const w = c.addWindow(), one = c.addTab(w.id, { url: 'https://a.example/' }), p = c.addWindow({ incognito: true }), two = c.addTab(p.id, { url: SECRET });
  const { api, raw, count, mayPush, ready } = createPrivateGate(c.chrome);
  await ready();
  assert.deepEqual((await api.tabs.query({})).map((t) => t.id), [one.id]);
  assert.deepEqual(await api.tabs.query({ windowId: p.id }), []);
  assert.deepEqual((await api.windows.getAll()).map((x) => x.id), [w.id]);
  assert.equal((await raw.tabs.query({})).length, 2);
  assert.equal(await count(), 1);
  c.calls.length = 0;
  c.state.last = p.id;
  const { tabs, windows, scripting } = api;
  const refused: [string, () => Promise<unknown>][] = [
    ['get', () => tabs.get(two.id)], ['its window', () => windows.get(p.id)], ['the last one with the keys', () => windows.getLastFocused()],
    ['update', () => tabs.update(two.id, { url: 'https://x.example/' })], ['remove', () => tabs.remove([one.id, two.id])], ['reload', () => tabs.reload(two.id)], ['back', () => tabs.goBack(two.id)],
    ['a message', () => tabs.sendMessage(two.id, { type: 'x' })], ['a move into it', () => tabs.move(one.id, { windowId: p.id, index: -1 })], ['a tab in it', () => tabs.create({ windowId: p.id, url: SECRET })],
    ['a tab of its', () => tabs.create({ windowId: w.id, openerTabId: two.id })], ['a window round it', () => windows.create({ tabId: two.id })], ['a private window', () => windows.create({ incognito: true })],
    ['its place', () => windows.update(p.id, { left: 1 })], ['its closing', () => windows.remove(p.id)], ['a script', () => scripting.executeScript({ target: { tabId: two.id }, func: () => 1 })],
    ['a picture of it', () => tabs.captureVisibleTab(p.id)], ['…of whatever is in front', () => tabs.captureVisibleTab()], ['zoom', () => tabs.getZoom(two.id)],
  ];
  for (const [what, call] of refused) {
    await assert.rejects(call(), (e: Error) => !/secret/.test(e.message), what);
    assert.deepEqual(c.calls, [], what);
  }
  await tabs.update(one.id, { active: true });
  assert.equal(c.calls.length, 1);
  // One it hasn't been told of: looked at first.
  c.state.access = false;
  const late = c.addTab(p.id, { url: SECRET });
  c.state.access = true;
  c.calls.length = 0;
  await assert.rejects(tabs.update(late.id, { url: 'https://x.example/' }));
  assert.deepEqual(c.calls, []);
  assert.deepEqual([mayPush(p.id, {}), mayPush(w.id, { tabId: two.id }), mayPush(null, { windowId: p.id }), mayPush(w.id, { tabId: one.id }), mayPush(null, {})], [false, false, false, true, true]);
});

test('its source: the browser itself, private tabs and all, is asked in the few places meant for it, and private windows are made in two', () => {
  const dir = new URL('../extension/', import.meta.url);
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.includes('tests/'));
  const read = (f: string) => readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  const holds = (re: RegExp, among = files) => among.filter((f) => re.test(read(f))).sort();
  const background = files.filter((f) => f === 'background.ts' || f.startsWith('background/') || /^engines\/.*\/(engine|onboarding|newtab-hint|foreground|closed-windows|new-tabs)\.ts$/.test(f));
  assert.deepEqual(holds(/globalThis\.(browser|chrome)\b/, background), ['background/store.ts'], 'one browser object, behind the gate');
  assert.deepEqual(holds(/\bgate\.raw\b|\{ raw \} = gate/, files), ['background/handlers.ts', 'background/private-pages.ts']);
  // handlers.ts: whether anything at all is open (upgrade.ts), and the browser's own private window.
  const uses = [...read('background/handlers.ts').matchAll(/gate\.raw[^;\n]*/g)].map((m) => m[0]);
  assert.equal(uses.length, 3, uses.join('\n'));
  assert.ok(uses.some((u) => u.startsWith('gate.raw.windows.create({ ...p, incognito: true }')), uses.join('\n'));
  assert.deepEqual(holds(/incognito: true/, background).filter((f) => f !== 'background/private-gate.ts'), ['background/handlers.ts', 'background/private-pages.ts', 'background/private.ts']);
  // Neither makes a tab, and what makes a window always says it's private.
  for (const f of ['background/private-pages.ts', 'background/private.ts']) assert.ok(!/tabs\.create|incognito: false/.test(read(f)), f);
  for (const call of read('background/private-pages.ts').match(/windows\.create\([^\n]*/g) ?? []) assert.match(call, /incognito: true/);
  // Only the link's own word of them goes past the push's check.
  assert.deepEqual(holds(/pushPrivate/, files), ['background/handlers.ts', 'background/link.ts']);
  // Kept as it is in every build: the person's switch decides, no manifest does.
  for (const f of ['manifest.json', 'engines/chromium/manifest.json', 'engines/gecko/manifest.json', 'engines/webkit/safari/manifest.json']) assert.ok(!/incognito|"downloads"/.test(readFileSync(new URL(f, dir), 'utf8')), f);
});
