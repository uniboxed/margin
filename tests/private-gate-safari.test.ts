// private-gate.test.ts in Safari's build: what only Safari's copy does for a page, and what each would have done for a private
// one. Its icon is fetched by the background, which goes out as the normal profile; the note about Safari's new-tab setting
// keeps addresses for the session; its colour is read from a picture of the window; the app is told of each new tab.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startFakeApp } from './fake-app.ts';
import { privateBrowser, useBrowser } from './support/private-browser.ts';
import { elapse, until } from './support/wait.ts';

const SECRET = 'https://secret.example/?q=surprise';
const b = privateBrowser({ scheme: 'safari-web-extension' });
// (Safari says no opener, and has no word of a page's new tab.)
delete (b.chrome.webNavigation as any).onCreatedNavigationTarget;
useBrowser(b, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15');
(globalThis as any).document = {}; // (its background is a page: the link's socket opens in no worker of Safari's)
const app = await startFakeApp();
Object.assign(b.session, { alive: true, since: 1, startWorkAt: Date.now(), appLinkKept: { port: app.port, token: app.token, key: app.key } });
b.addWindow({ id: 1, focused: true });
b.addTab(1, { url: 'https://normal.example/', title: 'Normal' });
b.addWindow({ id: 5, incognito: true });
const secret = b.addTab(5, { url: SECRET, title: 'A secret title' });
await elapse(30, 'both pages loaded');

await import('../extension/background.ts');
const { appLink } = await import('../extension/background/app-link.ts');
const { capabilities } = await import('../extension/shared/capabilities.ts');
const hello = await app.next('hello');
await app.next('snapshot');
await elapse(300, 'what it says of the normal window as the link comes');
after(async () => { appLink.stop(); await app.close(); });

let reqs = 0;
async function asks(type: string, payload: Record<string, unknown> = {}): Promise<any> {
  const id = ++reqs;
  app.send({ k: 'req', id, epoch: hello!.epoch, windowId: null, type, payload });
  const reply = await app.next('reply', { test: (m) => m.id === id });
  return reply?.ok ? reply.result : reply;
}
async function came(go: () => unknown, ms = 60) {
  const at = [app.received.length, b.calls.length, b.fetched.length, b.lines.length, b.posted.length];
  await go();
  await elapse(ms, 'everything the background does about it');
  const pushed = app.received.slice(at[0]).filter((m) => m.k === 'push').map((m) => m.msg);
  const calls = b.calls.slice(at[1]), fetched = b.fetched.slice(at[2]), posted = b.posted.slice(at[4]) as any[];
  return { pushed, calls, fetched, posted, all: JSON.stringify([app.received.slice(at[0]), calls, fetched, b.lines.slice(at[3]), posted]) };
}
// (The normal window's pages are read a while later too, for their colour: not what's looked for here.)
const itsOwn = ({ name, args }: { name: string, args: any[] }) => name.startsWith('alarms') || b.tabs.get(args[0]?.target?.tabId)?.incognito === false || (name === 'tabs.captureVisibleTab' && args[0] === 1);
async function nothing(what: string, go: () => unknown, ms?: number) {
  const got = await came(go, ms);
  assert.deepEqual([got.pushed, got.fetched, got.calls.filter((c) => !itsOwn(c))], [[], [], []], what);
  assert.ok(!got.posted.some((m) => m.type === 'event'), `${what}: ${JSON.stringify(got.posted)}`);
  assert.ok(!/secret/i.test(got.all), `${what}: ${got.all.slice(0, 400)}`);
}

test('Safari\'s build, let into private windows, says so', () => {
  assert.equal(capabilities.name, 'safari');
  assert.equal(hello!.privateAccess, true);
});

test('a private page\'s icon: never fetched, never said; an item\'s page\'s is', async () => {
  const shown = await asks('hostShow', { windowId: 1, itemId: 't-normal', url: 'https://normal.example/' });
  await until(() => b.local.appLink?.hosts === true, { what: 'the link\'s own word that it hosts, written' });
  await nothing('its icon', () => b.ask(secret.id, 'pageIcon', { href: 'https://secret.example/icon.png' }));
  const got = await came(() => b.ask(shown.tabId, 'pageIcon', { href: 'https://normal.example/icon.png' }));
  assert.equal(got.fetched[0], 'https://normal.example/icon.png');
});

test('new tabs of a private window: no address kept for the note about Safari\'s setting, the app told of none', async () => {
  // (A page from nothing, twice at one address: Safari's homepage, as that note counts it.)
  for (let i = 0; i < 2; i++) await nothing('a page from nothing', () => { b.addTab(5, { url: SECRET, index: 3 }); });
  await nothing('Margin\'s new-tab page', () => { const t = b.addTab(5, { url: 'safari-web-extension://test/newtab/newtab.html', index: 4 }); return b.ask(t.id, 'newTabPage'); });
  assert.ok(!JSON.stringify(b.session).includes('secret'));
  const got = await came(() => { b.addTab(1, { url: 'https://home.example/', index: 3 }); }, 120);
  assert.ok(got.posted.some((m) => m.type === 'event'), 'a normal window\'s is told');
  assert.match(JSON.stringify(b.session.newTabHint), /home\.example/, 'and counted');
});

test('its colour, its place in its history, a page of Safari\'s own: no picture taken, nothing said', async () => {
  await nothing('its toolbar', () => b.ask(secret.id, 'toolbarTint', { url: SECRET, color: '#ffffff', spot: [0.5, 0], pictured: true }), 1400);
  await nothing('its history', () => b.ask(secret.id, 'pageHistory', { url: SECRET, key: 'k', length: 2, index: 0, entries: 1, how: 'push' }));
  await nothing('its warning', () => { const t = b.addTab(5, { url: 'https://secret.example/expired' }); b.change(t, { status: 'complete' }); }, 1400);
  await nothing('its swipe', () => b.ask(secret.id, 'gesture', { kind: 'swipe', state: 'start', progress: 1 }));
  await nothing('its wheel', () => b.ask(secret.id, 'mouseWheel', { on: true }));
});

test('a tab in one of Margin\'s own private popups: offered as that page\'s, Safari saying no opener', async () => {
  const made = await asks('privatePage', { id: 'private-1', url: 'https://youtube.com/', left: 1, top: 1, width: 800, height: 600 });
  assert.equal(b.tabs.get(made.tabId)!.url, 'https://www.youtube.com/', 'the address as Safari is to be asked for it');
  const got = await came(() => { b.addTab(made.windowId, { url: 'https://link.example/' }); });
  assert.deepEqual(got.pushed.filter((m) => m.type === 'privateOpened').map((m) => [m.from, m.url]), [['private-1', 'https://link.example/']]);
  assert.ok(got.pushed.every((m) => m.type === 'privateOpened' || m.type === 'privatePage'));
});

test('after all of that: nothing private stored or fetched', async () => {
  assert.deepEqual(await asks('privatePages', { keep: [] }), { ids: [] });
  assert.ok(!/secret/i.test(JSON.stringify([b.local, b.session, b.fetched, b.posted, b.lines])));
});
