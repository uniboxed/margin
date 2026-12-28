// Margin 2 Phase 2 step 7: what pages said in their own UI, said by
// Margin.app's overlay. The copy's side, against a fake of the browser's API
// (the background as tests/no-ui-in-pages.test.ts runs it) and a stand-in for
// the link: the notices the copy decides and pushes for a window (a page
// whose Margin is gone, one bound to an older copy), their buttons coming
// back as `noticeAction`, which tabs are loading (the tab's status, the page
// being left, a site's own navigation). And the rest of the way: the words
// (shared/notices.ts), the overlay's notices and gestures
// (ui/app-feedback.ts), the app host's loading and failures
// (ui/host-app.ts), the gesture's view model, the page's own tellers
// (content/loads.ts, content/trackpad.ts gestureTeller). Safari's New Tab
// note: tests/wake.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser, type FakeBrowserApi, type FakeInjection } from './fake-browser.ts';
import type { Said } from '../extension/background/link.ts';
import type { UiState } from '../app/shared/ui/view-model.ts';
import { elapse, untilOr } from './support/wait.ts';


// Every event's listeners, by the event's name: each called with what that event gives.
const listeners: Record<string, ((...args: any[]) => unknown)[]> = {};
const event = (name: string) => ({ addListener: (fn: (...args: any[]) => unknown) => (listeners[name] ??= []).push(fn), removeListener() {}, hasListener: () => false });
const fire = (name: string, ...args: unknown[]) => Promise.all((listeners[name] ?? []).map((fn) => fn(...args)));

const fake = {
  tabs: new Map<number, BrowserTab>(), nextId: 500, created: [] as (string | undefined)[], removed: [] as number[],
  local: {} as Record<string, any>, session: {} as Record<string, any>, // stored JSON
  registered: new Map<string, BrowserRegisteredContentScript>(), toPages: [] as (string | undefined)[],
  updated: [] as ({ id: number } & Record<string, unknown>)[], script: null as ((details: FakeInjection) => unknown) | null,
};
const pick = (store: Record<string, any>, keys?: string | string[] | Record<string, any> | null) => {
  if (keys == null) return structuredClone(store);
  const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
  return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
};
// Every fetch answered with an empty document: only what Margin reads of a response.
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
  alarms: { get: async () => ({}), create: async () => {}, onAlarm: event('onAlarm') }, // (no clear: Margin never calls it)
  commands: { onCommand: event('onCommand') },
  windows: {
    get: async (id) => ({ id, focused: true }), getAll: async () => [{ id: 1, focused: true }], getLastFocused: async () => ({ id: 1 }),
    update: async () => {}, create: async () => ({}), onFocusChanged: event('onFocusChanged'), onRemoved: event('wRemoved'), onBoundsChanged: event('wBounds'),
  },
  tabs: {
    get: async (id) => { const t = fake.tabs.get(id); if (!t) throw new Error(`No tab with id: ${id}`); return { ...t }; },
    query: async (filter = {}) => [...fake.tabs.values()].filter((t) => (filter.active == null || t.active === filter.active) && (filter.windowId == null || t.windowId === filter.windowId)).map((t) => ({ ...t })),
    update: async (id, props) => { fake.updated.push({ id, ...props }); return { ...fake.tabs.get(id) }; },
    create: async ({ windowId, url }) => {
      const tab = { id: fake.nextId++, windowId: windowId ?? 1, url, title: '', index: fake.tabs.size, active: false, status: 'loading' };
      fake.tabs.set(tab.id, tab);
      fake.created.push(url);
      return { ...tab };
    },
    remove: async (ids) => { for (const id of ([] as number[]).concat(ids)) { fake.removed.push(id); fake.tabs.delete(id); } },
    sendMessage: async (tabId, message) => { fake.toPages.push(message?.type); return undefined; },
    getZoom: async () => 1, getZoomSettings: async () => ({ defaultZoomFactor: 1 }), reload: async (id) => { fake.updated.push({ id, reload: true }); },
    onActivated: event('onActivated'), onCreated: event('onCreated'), onUpdated: event('onUpdated'), onRemoved: event('onRemoved'),
    onMoved: event('onMoved'), onAttached: event('onAttached'), onDetached: event('onDetached'), onZoomChange: event('onZoomChange'),
  },
  scripting: {
    executeScript: async (details) => [{ result: fake.script ? fake.script(details) : true }],
    getRegisteredContentScripts: async ({ ids } = {}) => [...fake.registered.values()].filter((s) => !ids || ids.includes(s.id)).map((s) => structuredClone(s)),
    registerContentScripts: async (list) => { for (const s of list) fake.registered.set(s.id, structuredClone(s)); },
    unregisterContentScripts: async ({ ids } = {}) => { for (const id of ids ?? [...fake.registered.keys()]) fake.registered.delete(id); },
    updateContentScripts: async () => {},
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
    session: {
      get: async (keys) => pick(fake.session, keys),
      set: async (items) => { Object.assign(fake.session, structuredClone(items)); },
      remove: async () => {},
    },
    onChanged: event('sChanged'),
  },
});

fake.tabs.set(1, { id: 1, windowId: 1, url: 'https://a.test/', title: 'A', index: 0, active: true, status: 'complete' });
fake.session.alive = true;
fake.session.since = 1;
fake.session.startWorkAt = Date.now();

const sender = (id: number) => ({ tab: { ...fake.tabs.get(id) }, url: fake.tabs.get(id)?.url });
function ask(type: string, payload = {}, from = 1) {
  return new Promise<any>((resolve) => { // (the handler's answer: Margin's own protocol)
    listeners.onMessage[0]({ type, ...payload }, sender(from), (reply: unknown) => resolve(reply));
  });
}

await import('../extension/background.ts');
const store = await import('../extension/background/store.ts');
await untilOr(() => store.isSynced(), { timeout: 1000, interval: 10 });
assert.ok(store.isSynced(), 'synced');

// The link, linked: what's pushed to each window's overlay.
const pushed: { windowId: number | null, msg: Said }[] = [];
let linked = true;
const stand = { linked: () => linked, push: (windowId: number | null, msg: Said) => { if (!linked) return false; pushed.push({ windowId, msg }); return true; } };
const notices = await import('../extension/background/notices.ts');
const pageLoads = await import('../extension/background/page-loads.ts');
notices.useLinkForTests(stand);
pageLoads.useLinkForTests(stand);
const { repairCutOff, forgetCurrent } = await import('../extension/background/tabs.ts');
const words = await import('../extension/shared/notices.ts');
const { createAppNotices, createGestureFeedback, gestureInsets, GESTURE_DONE_MS, GESTURE_LEAVE_MS } = await import('../app/shared/ui/app-feedback.ts');
const { createGestureMotion, TAU_MS } = await import('../app/shared/ui/gesture-motion.ts');
const { createAppHost } = await import('../app/shared/ui/host-app.ts');
const { buildViewModel } = await import('../app/shared/ui/view-model.ts');
const { startLoads, TRANSITION_MS } = await import('../extension/content/loads.ts');
const { gestureTeller, GESTURE_TELL_MS } = await import('../extension/content/trackpad.ts');
type Shown = Parameters<Parameters<typeof createGestureFeedback>[0]['set']>[0];
type Told = Parameters<Parameters<typeof gestureTeller>[1]>[0];
const kinds = (kind: string) => pushed.filter((p) => p.msg.type === 'notice' && p.msg.kind === kind);

// ---- the words ------------------------------------------------------------------

test('notices: Margin\'s words, each kind\'s buttons; a switch that didn\'t happen gets the notice for why', () => {
  assert.deepEqual(Object.keys(words.NOTICES).sort(), ['browser-outside', 'browser-profile', 'browser-start', 'default-browser', 'desktop-full', 'desktop-permission', 'desktop-shared', 'downloads', 'link-routed', 'new-tab-setting', 'no-answer', 'not-responding', 'not-shown', 'safari-profile', 'safari-restart', 'tab-gone', 'theme-failed', 'updated-while-open']);
  // Links from other apps (margin-core session/links.rs): a rule's link said with its space and rule, Open Here Instead;
  // the one question about the default browser, answered once whatever the answer.
  assert.equal(words.fillNotice(words.NOTICES['link-routed'].text, { space: 'Work', rule: 'github.com' }), 'Opened in Work: a link rule sends github.com there.');
  assert.equal(words.fillNotice(words.NOTICES['link-routed'].text, { space: 'Work', rule: '\u0007x'.repeat(40) }).length <= 120, true, 'a rule\'s words bounded');
  assert.deepEqual(words.NOTICES['link-routed'].actions.map((a) => a.id), ['here', 'ok']);
  assert.deepEqual(words.NOTICES['default-browser'].actions.map((a) => a.id), ['use', 'later']);
  assert.equal(words.NOTICES['default-browser'].expires, 'later');
  // Its words by the OS: how the person confirms it there (macOS asks; Windows lets only the person choose, in Settings).
  const asked = (os: unknown) => words.fillNotice(words.NOTICES['default-browser'].text, { os });
  assert.equal(asked('mac'), 'Open links from other apps in Margin? Links from email, chat and other apps then open here, in the space your link rules pick. macOS asks you to confirm. You can change this in Settings › Browsing.');
  assert.equal(asked('win'), 'Open links from other apps in Margin? Links from email, chat and other apps then open here, in the space your link rules pick. Windows Settings opens, where you choose Set default. You can change this in Settings › Browsing.');
  assert.equal(asked(undefined), asked('mac'), 'no OS said: the Mac\'s');
  // Chrome's or Edge's profile Margin couldn't start (margin-core session/hosting.rs browser_copy): the browser's name
  // and the space's filled in.
  assert.match(words.fillNotice(words.NOTICES['browser-profile'].text, { browser: 'Edge', space: 'Work' }), /^Margin couldn’t open the Edge profile of “Work”/);
  assert.match(words.fillNotice(words.NOTICES['browser-start'].text, { browser: 'Chrome', space: 'Work' }), /Chrome/);
  assert.match(words.fillNotice(words.NOTICES['browser-start'].text, {}), /your browser/, 'no name: said plainly');
  assert.equal(words.fillNotice('{browser}', { browser: 'Edge\u0007' }), 'Edge');
  // Why Margin has no Desktop of its own (OwnDesktop.swift): what helps, and the page of System Settings it's on.
  assert.deepEqual(['permission', 'shared', 'full'].map((why) => words.NOTICES[`desktop-${why}`].actions.map((a) => a.id)), [['access', 'later'], ['desktop', 'later'], ['ok']]);
  assert.match(words.NOTICES['desktop-shared'].text, /“Displays have separate Spaces”/);
  assert.match(words.NOTICES['not-responding'].text, /isn’t responding on this page/);
  assert.deepEqual(words.NOTICES['not-responding'].actions.map((a) => a.id), ['reload', 'later']);
  assert.match(words.NOTICES['updated-while-open'].text, /Quit and reopen Safari/);
  assert.match(words.NOTICES['new-tab-setting'].text, /Safari Settings › General, set “New tabs open with” to Margin/, 'the set-up window\'s words');
  assert.equal(words.isNoticeAction('new-tab-setting', 'never'), true);
  assert.equal(words.isNoticeAction('new-tab-setting', 'reload'), false);
  assert.equal(words.isNotice('toString'), false);
  assert.equal(words.switchFailure('That tab is no longer open'), 'tab-gone');
  assert.equal(words.switchFailure('No tab with id: 4'), 'tab-gone');
  assert.equal(words.switchFailure('no answer from Margin: timedOut'), 'no-answer');
  assert.equal(words.switchFailure('Too late'), 'not-shown');
  assert.equal(words.switchFailure('no answer from Margin: down'), null, 'the link down: the overlay says it\'s reconnecting');
  assert.equal(words.switchFailure('a newer copy of Margin is running'), null);
  assert.equal(words.switchFailure(null), null, 'no reason given: no notice (as pages had it)');
});

// ---- the copy deciding -------------------------------------------------------------

test('a page in front whose Margin is gone: "isn\'t responding" in its window\'s overlay, once a page; Reload loads it again (a GET), and it\'s not said again', async () => {
  pushed.length = 0;
  notices.resetNotices();
  fake.tabs.set(30, { id: 30, windowId: 4, url: 'https://draft.test/', title: 'Draft', index: 2, active: true, status: 'complete' });
  fake.script = () => ({ cutOff: true, busy: true, hidden: false, proven: false }); // something typed: not reloaded by Margin
  assert.equal(await repairCutOff({ ...fake.tabs.get(30) }), 'quiet');
  assert.deepEqual(kinds('not-responding'), [{ windowId: 4, msg: { type: 'notice', kind: 'not-responding', tabId: 30 } }]);
  assert.equal(fake.updated.filter((u) => u.id === 30).length, 0, 'not loaded again by Margin: in use');
  forgetCurrent(30);
  await repairCutOff({ ...fake.tabs.get(30) });
  assert.equal(kinds('not-responding').length, 1, 'said once a page');
  const reply = await ask('noticeAction', { notice: 'not-responding', action: 'reload', tabId: 30 });
  assert.deepEqual(reply, { ok: true, result: true });
  assert.deepEqual(fake.updated.filter((u) => u.id === 30), [{ id: 30, url: 'https://draft.test/' }], 'a GET of its address');
  notices.resetNotices();
  notices.noticeAnswered('not-responding', 30, 'https://draft.test/');
  assert.equal(notices.tellNotice(4, 'not-responding', { tabId: 30, url: 'https://draft.test/' }), false, 'answered: never again for that page');
  assert.equal(notices.tellNotice(4, 'not-responding', { tabId: 30, url: 'https://draft.test/other' }), true, 'another page in that tab may');
  fake.script = null;
});

test('a page behind whose Margin is gone: no notice (Margin loads it again)', async () => {
  pushed.length = 0;
  notices.resetNotices();
  fake.tabs.set(31, { id: 31, windowId: 4, url: 'https://behind.test/', title: 'Behind', index: 3, active: false, status: 'complete' });
  fake.script = () => ({ cutOff: true, busy: false, hidden: true, proven: false });
  assert.equal(await repairCutOff({ ...fake.tabs.get(31) }), 'reloaded');
  assert.deepEqual(kinds('not-responding'), []);
  fake.script = null;
});

test('a page in front bound to an older copy Safari still runs: "updated while Safari was open"; behind, nothing', async () => {
  pushed.length = 0;
  notices.resetNotices();
  fake.tabs.set(32, { id: 32, windowId: 5, url: 'https://old.test/', title: 'Old', index: 0, active: true, status: 'complete' });
  fake.tabs.set(33, { id: 33, windowId: 5, url: 'https://old2.test/', title: 'Old 2', index: 1, active: false, status: 'complete' });
  fake.script = () => ({ cutOff: false, otherCopy: true });
  assert.equal(await repairCutOff({ ...fake.tabs.get(33) }), false);
  assert.deepEqual(kinds('updated-while-open'), [], 'behind: nothing');
  assert.equal(await repairCutOff({ ...fake.tabs.get(32) }), false);
  assert.deepEqual(kinds('updated-while-open'), [{ windowId: 5, msg: { type: 'notice', kind: 'updated-while-open', tabId: 32 } }]);
  assert.deepEqual(await ask('noticeAction', { notice: 'updated-while-open', action: 'ok', tabId: 32 }), { ok: true, result: true });
  fake.script = null;
});

test('not linked: kept, and said once linked if its page is still in front; only Margin\'s own kinds', async () => {
  pushed.length = 0;
  notices.resetNotices();
  linked = false;
  assert.equal(notices.tellNotice(1, 'not-responding', { tabId: 1, url: 'https://a.test/' }), false);
  assert.equal(notices.tellNotice(1, 'updated-while-open', { tabId: 2, url: 'https://b.test/' }), false);
  assert.equal(notices.tellNotice(1, 'not-responding', { tabId: 3, url: 'https://c.test/', now: Date.now() - 2 * notices.PENDING_MS }), false);
  assert.deepEqual(pushed, [], 'nowhere to say it yet');
  linked = true;
  const tabs: Record<number, Partial<BrowserTab>> = { 1: { id: 1, windowId: 1, active: true, url: 'https://a.test/' }, 2: { id: 2, windowId: 1, active: false, url: 'https://b.test/' }, 3: { id: 3, windowId: 1, active: true, url: 'https://c.test/' } };
  assert.equal(await notices.linkedAgain({ getTab: async (id) => tabs[id] }), 1);
  assert.deepEqual(pushed, [{ windowId: 1, msg: { type: 'notice', kind: 'not-responding', tabId: 1 } }], 'the page still in front: said; one behind now, or decided too long ago: not');
  assert.equal(await notices.linkedAgain({ getTab: async (id) => tabs[id] }), 0, 'once');
  pushed.length = 0;
  assert.equal(notices.tellNotice(1, 'nonsense', { tabId: 1 }), false);
  assert.deepEqual(pushed, []);
});

test('noticeAction: "Don\'t show again" on the New Tab note turns its setting off; anything not a notice\'s button is refused', async () => {
  assert.deepEqual(await ask('noticeAction', { notice: 'new-tab-setting', action: 'never', tabId: 1 }), { ok: true, result: true });
  assert.equal((await store.load()).settings.newTabHint, false);
  assert.deepEqual(await ask('noticeAction', { notice: 'new-tab-setting', action: 'reload', tabId: 1 }), { ok: true, result: false });
  assert.deepEqual(await ask('noticeAction', { notice: 'whatever', action: 'ok' }), { ok: true, result: false });
  const { APP_REQUESTS } = await import('../extension/background/link.ts');
  assert.ok(APP_REQUESTS.has('noticeAction'), 'a request the app\'s UI makes');
  await store.mutate((s) => ({ ...s, settings: { ...s.settings, newTabHint: true } }));
});

test('loading: the tab\'s status, the page being left, a site\'s own navigation, each for its window\'s overlay, a moment after it changes', async () => {
  pageLoads.resetLoads();
  pushed.length = 0;
  const loads = () => pushed.filter((p) => p.msg.type === 'loading').map((p) => [p.windowId, p.msg.tabIds]);
  // The page in front being left (its beforeunload): long before Safari says the tab is loading.
  await ask('pageLoading', { on: true, why: 'leaving' }, 1);
  await elapse(40, 'unexamined: was a fixed wait');
  assert.deepEqual(loads(), [[1, [1]]]);
  await fire('onUpdated', 1, { status: 'loading' }, { ...fake.tabs.get(1), status: 'loading' });
  await elapse(40, 'unexamined: was a fixed wait');
  assert.deepEqual(loads(), [[1, [1]]], 'loading still: nothing new to say');
  await fire('onUpdated', 1, { status: 'complete' }, { ...fake.tabs.get(1), status: 'complete' });
  await elapse(40, 'unexamined: was a fixed wait');
  assert.deepEqual(loads(), [[1, [1]], [1, []]], 'its next page loaded: done, the leaving too');
  // A same-page navigation.
  await ask('pageLoading', { on: true, why: 'navigating' }, 1);
  await elapse(40, 'unexamined: was a fixed wait');
  await ask('pageLoading', { on: false, why: 'navigating' }, 1);
  await elapse(40, 'unexamined: was a fixed wait');
  assert.deepEqual(loads().slice(2), [[1, [1]], [1, []]]);
  // A tab in another window: told to that window only; closed: gone.
  await fire('onUpdated', 30, { status: 'loading' }, { ...fake.tabs.get(30), status: 'loading' });
  await elapse(40, 'unexamined: was a fixed wait');
  assert.deepEqual(loads().at(-1), [4, [30]]);
  await fire('onRemoved', 30, { windowId: 4, isWindowClosing: false });
  await elapse(40, 'unexamined: was a fixed wait');
  assert.deepEqual(loads().at(-1), [4, []]);
  assert.deepEqual(pageLoads.loadingTabs(1), []);
});

test('loading: a sign that never ends goes after its time', async () => {
  pageLoads.resetLoads();
  pushed.length = 0;
  const { MAX_MS } = pageLoads;
  const was = MAX_MS.leaving;
  MAX_MS.leaving = 60;
  try {
    pageLoads.pageSaid(7, 2, true, 'leaving');
    await elapse(30, 'MAX_MS.leaving (60 ms), under test');
    assert.deepEqual(pageLoads.loadingTabs(2), [7]);
    await elapse(80, 'MAX_MS.leaving (60 ms), under test');
    assert.deepEqual(pageLoads.loadingTabs(2), []);
    assert.deepEqual(pushed.filter((p) => p.msg.type === 'loading').map((p) => p.msg.tabIds), [[7], []]);
  } finally {
    MAX_MS.leaving = was;
  }
});

// ---- the overlay drawing it ----------------------------------------------------------

type AppNotice = Parameters<Parameters<typeof createAppNotices>[0]['show']>[0];
function overlayNotices(front: () => number | null = () => 12) {
  const shown: AppNotice[] = [];
  const sent: [string, Record<string, any>][] = [];
  const timers: { fn: () => void, ms: number }[] = [];
  const n = createAppNotices({
    show: (v) => shown.push(v),
    send: (type, payload) => sent.push([type, payload]),
    frontTab: front,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimer: () => {},
  });
  return { n, shown, sent, timers };
}

test('the overlay\'s notices: a pushed kind drawn in Margin\'s words; its button closes it and goes to the copy as noticeAction, with its tab', () => {
  const { n, shown, sent, timers } = overlayNotices();
  assert.equal(n.push({ type: 'notice', kind: 'not-responding', tabId: 12 }), true);
  const v = shown.at(-1)!;
  assert.equal(v.text, words.NOTICES['not-responding'].text);
  assert.deepEqual(v.actions.map((a) => a.label), ['Reload', 'Not now']);
  assert.equal(timers.at(-1)!.ms, 20000);
  assert.equal(n.run({ id: 'someone else', action: 'reload' }), false);
  assert.equal(n.run({ id: v.id, action: 'reload' }), true);
  assert.deepEqual(sent, [['noticeAction', { notice: 'not-responding', action: 'reload', tabId: 12 }]]);
  assert.equal(n.current, null);
  assert.equal(n.push({ type: 'notice', kind: 'make me say this' }), false, 'only Margin\'s kinds: no words from the link');
});

test('the note about Safari\'s new tabs: Don\'t show again turns its switch off in Margin\'s own Settings too', () => {
  const { n, shown, sent } = overlayNotices();
  const press = (action: string) => { n.push({ type: 'notice', kind: 'new-tab-setting', tabId: 12 }); n.run({ id: shown.at(-1)!.id, action }); return sent.splice(0); };
  assert.deepEqual(press('ok').map(([type]) => type), ['noticeAction']);
  assert.deepEqual(press('never'), [['noticeAction', { notice: 'new-tab-setting', action: 'never', tabId: 12 }], ['updateSettings', { patch: { newTabHint: false } }]]);
});

test('the overlay\'s notices: one about a tab\'s page goes once another tab is in front; a switch\'s goes by itself; the newest takes the place', () => {
  let front = 12;
  const { n, shown, timers } = overlayNotices(() => front);
  n.push({ type: 'notice', kind: 'updated-while-open', tabId: 12 });
  n.front(12);
  assert.ok(n.current);
  front = 13;
  n.front(13);
  assert.equal<unknown>(n.current, null); // (as unknown: a bare null would narrow n.current for good)
  assert.equal(shown.at(-1), null, 'taken down');
  // About a tab not in front yet (a switch to it under way): kept until it has been.
  n.push({ type: 'notice', kind: 'not-responding', tabId: 14 });
  n.front(13);
  assert.equal(n.current?.kind, 'not-responding');
  n.front(14);
  n.front(13);
  assert.equal<unknown>(n.current, null);
  // A switch this overlay asked for that didn't happen, with why (the copy's own `switch-failed` is gone: no notice).
  assert.equal(n.push({ type: 'switch-failed', tabId: 5, reason: 'That tab is no longer open' }), false, 'the copy\'s: none now');
  assert.equal(n.switchFailed(undefined), false, 'no reason: no notice');
  assert.equal(n.switchFailed('That tab is no longer open'), true);
  assert.equal(shown.at(-1)!.text, 'That tab is no longer open.');
  assert.equal(timers.at(-1)!.ms, 4000);
  assert.equal(n.switchFailed('no answer from Margin: timedOut'), true);
  assert.equal(n.current!.kind, 'no-answer', 'the newest');
  timers.at(-1)!.fn();
  assert.equal(n.current, null, 'after its time');
  assert.equal(n.switchFailed('no answer from Margin: down'), false);
});

test('the app host: the window\'s tabs loading from the copy\'s push, drawn as the rows\' and the tab in front\'s loading; why a request failed', async () => {
  const { toStorage } = await import('../extension/shared/stored.ts');
  const { smallState, W } = await import('./ui/fixtures.ts');
  const state = smallState();
  const raw = toStorage(state, ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], { origin: 'o', since: 1, synced: true });
  const front = Object.values(state.tabs).find((t) => t.windowId === W && t.active)!; // smallState has one
  const before = buildViewModel({ state: { ...state, openTabsBy: null }, ui: { windowId: W, mode: 'fullscreen' } });
  const other = before.space.today.find((r) => r.id !== front.id && r.open)!;
  let answer: { ok: boolean, error: string, stale?: boolean } = { ok: false, error: 'That tab is no longer open' };
  const noticed: { id?: string, action?: string }[] = [];
  const host = createAppHost({
    hello: { windowId: W, state: raw, windows: [{ windowId: W, state: 'fullscreen', activeTabId: front.id }] },
    post: async (op) => (op === 'send' ? JSON.stringify(answer) : null),
    onNotice: (arg) => noticed.push(arg),
    warn: () => {},
  });
  assert.equal(host.frontTabId, front.id);
  let drawn = 0;
  host.onState(() => drawn++);
  host.receive({ type: 'push', msg: { type: 'loading', tabIds: [front.id, other.id, 'x'] } });
  assert.equal(drawn, 1);
  assert.deepEqual(host.loading.sort(), [front.id, other.id].sort());
  const vm = buildViewModel({ state: host.getState(), ui: { windowId: W, mode: 'fullscreen' }, platform: host.platform });
  assert.equal(vm.tab!.loading, true, 'the tab in front');
  const row = vm.space.today.find((r) => r.id === other.id);
  assert.ok(row, 'its row');
  assert.equal(row!.loading, true, 'loading');
  host.receive({ type: 'push', msg: { type: 'loading', tabIds: [front.id, other.id] } });
  assert.equal(drawn, 1, 'the same set: nothing drawn again');
  host.receive({ type: 'push', msg: { type: 'loading', tabIds: [] } });
  assert.equal(buildViewModel({ state: host.getState(), ui: { windowId: W }, platform: host.platform }).tab!.loading, false);
  // A request that failed: why, once, for the notice.
  assert.equal(await host.send('activateTab', { tabId: other.id }), undefined);
  assert.deepEqual(host.takeFailure(), { type: 'activateTab', error: 'That tab is no longer open' });
  assert.equal(host.takeFailure(), null, 'taken once');
  answer = { ok: false, stale: true, error: 'a newer copy of Margin is running' };
  await host.send('activateTab', { tabId: other.id });
  assert.equal(host.takeFailure(), null, 'a copy that stood back: nothing to say');
  // A notice's button: to the overlay's notices.
  assert.equal(host.perform('notice', { id: 'n#1', action: 'ok' }), true);
  assert.deepEqual(noticed, [{ id: 'n#1', action: 'ok' }]);
});

test('gestures: the view model\'s gesture from the overlay\'s feedback; done goes after a moment, one that stops being told after its time', () => {
  const set: Shown[] = [];
  const timers: { fn: () => void, ms: number }[] = [];
  const g = createGestureFeedback({ set: (v) => set.push(v), setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: () => {} });
  g.push({ kind: 'pull', state: 'pulling', progress: 0.43 });
  const vm = (ui: UiState['gesture']) => buildViewModel({ state: null, ui: { gesture: ui } }).gesture;
  assert.deepEqual({ ...vm(set.at(-1)) }, { pull: true, swipe: false, back: false, forward: false, armed: false, done: false, leaving: false, progress: 0.45, percent: 45 });
  assert.equal(timers.at(-1)!.ms, 1000);
  g.push({ kind: 'pull', state: 'trigger', progress: 1.2 });
  assert.deepEqual({ ...vm(set.at(-1)) }, { pull: true, swipe: false, back: false, forward: false, armed: true, done: true, leaving: false, progress: 1, percent: 100 });
  assert.equal(timers.at(-1)!.ms, GESTURE_DONE_MS);
  timers.at(-1)!.fn();
  assert.equal(set.at(-1), null);
  g.push({ kind: 'swipe', state: 'armed', progress: 1, direction: 1 });
  assert.deepEqual({ ...vm(set.at(-1)) }, { pull: false, swipe: true, back: false, forward: true, armed: true, done: false, leaving: false, progress: 1, percent: 100 });
  g.push({ kind: 'swipe', state: 'idle' });
  assert.equal(set.at(-1)!.state, 'leaving', 'let go while armed but not done (momentum cut it): backing out');
  timers.at(-1)!.fn();
  assert.equal(set.at(-1), null);
  assert.equal(vm(null), null);
});

test('gestures: the page tells a change of state at once, its progress in steps of 0.01 at most once a frame, the last one held back told after, nothing while idle', () => {
  let t = 0;
  const told: Told[] = [];
  const later: { fn: () => void, ms: number }[] = [];
  const tell = gestureTeller('pull', (g) => told.push(g), () => t, (fn, ms) => { later.push({ fn, ms }); return later.length as unknown as Timer; }, () => {}); // a stand-in handle for the timer
  tell({ state: 'idle', progress: 0 });
  assert.deepEqual<typeof told>(told, [], 'idle from idle: nothing');
  tell({ state: 'pulling', progress: 0.113 });
  t += 5; tell({ state: 'pulling', progress: 0.3 });
  assert.deepEqual(told.map((g) => [g.state, g.progress]), [['pulling', 0.11]], 'within the frame: held back');
  assert.equal(later.length, 1);
  assert.equal(later[0].ms, GESTURE_TELL_MS - 5);
  t += 4; tell({ state: 'pulling', progress: 0.34 });
  assert.equal(later.length, 1, 'one wait a frame, the newest told');
  t = GESTURE_TELL_MS; later[0].fn();
  assert.deepEqual(told.at(-1), { kind: 'pull', state: 'pulling', progress: 0.34, direction: 0 });
  t += 1; tell({ state: 'armed', progress: 1 });
  t += GESTURE_TELL_MS; tell({ state: 'armed', progress: 1.4 });
  t += 1; tell({ state: 'trigger', progress: 1 });
  assert.deepEqual(told.map((g) => [g.state, g.progress]), [['pulling', 0.11], ['pulling', 0.34], ['armed', 1], ['armed', 1.4], ['trigger', 1]]);
  const swipe: Told[] = [];
  gestureTeller('swipe', (g) => swipe.push(g), () => 0)({ state: 'pulling', progress: 0.5, direction: -1 });
  assert.deepEqual(swipe, [{ kind: 'swipe', state: 'pulling', progress: 0.5, direction: -1 }]);
});

test('gestures: drawn again only as what it is changes, how far it went to the easing every word; let go too soon, it backs out', () => {
  const set: Shown[] = [];
  const moved: [number, boolean][] = [];
  const timers: { fn: () => void, ms: number }[] = [];
  const g = createGestureFeedback({ set: (v) => set.push(v), progress: (v, fresh) => moved.push([v, fresh]), setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: () => {} });
  g.push({ kind: 'pull', state: 'pulling', progress: 0.2 });
  g.push({ kind: 'pull', state: 'pulling', progress: 0.4 });
  g.push({ kind: 'pull', state: 'pulling', progress: 0.6 });
  assert.equal(set.length, 1, 'progress alone: not drawn again');
  assert.deepEqual(moved, [[0.2, true], [0.4, false], [0.6, false]]);
  g.push({ kind: 'pull', state: 'armed', progress: 1 });
  assert.equal(set.length, 2);
  g.push({ kind: 'pull', state: 'idle' });
  assert.equal(set.at(-1)!.state, 'leaving', 'let go before it would: backing out');
  assert.deepEqual(moved.at(-1), [0, false], '…eased back to nothing');
  assert.equal(buildViewModel({ state: null, ui: { gesture: set.at(-1) } }).gesture!.leaving, true);
  assert.equal(timers.at(-1)!.ms, GESTURE_LEAVE_MS);
  g.push({ kind: 'pull', state: 'idle' });
  assert.equal(set.length, 3, 'a second idle: nothing more');
  timers.at(-1)!.fn();
  assert.equal(set.at(-1), null);
  assert.deepEqual(moved.at(-1), [0, true]);
  g.push({ kind: 'swipe', state: 'pulling', progress: 0.3, direction: -1 });
  g.push({ kind: 'swipe', state: 'pulling', progress: 0.3, direction: 1 });
  assert.equal(set.at(-1)!.direction, 1, 'the other way: drawn again');
});

test('gestures: the badge comes in at the edge of the page it\'s in: under its toolbar, or its pane\'s in a split', () => {
  // (A card 200 from the left and 10 from the other edges of a 1200 by 800 window, 44 of it the page's toolbar.)
  const card = { left: 200, top: 10, right: 10, bottom: 10, radius: 8 };
  const page = { insets: { left: 200, top: 54, right: 10, bottom: 10 }, outer: card, container: { width: 1200, height: 800 } };
  assert.deepEqual(gestureInsets(page), { left: 0, top: 44, right: 0, bottom: 0 });
  const split = { ...page, panes: [{ id: 'a', rect: [200, 54, 490, 736] }, { id: 'b', rect: [700, 54, 490, 736] }] };
  assert.deepEqual(gestureInsets(split, 'a'), { left: 0, top: 44, right: 500, bottom: 0 });
  assert.deepEqual(gestureInsets(split, 'b'), { left: 500, top: 44, right: 0, bottom: 0 });
  assert.deepEqual(gestureInsets(split, 'gone'), gestureInsets(page), 'a pane it doesn\'t have: the whole page');
});

test('gestures: the overlay\'s easing follows what was said every frame, never past it, and stops once there', () => {
  let t = 0;
  const frames: (() => void)[] = [];
  const applied: number[] = [];
  const motion = createGestureMotion({ apply: (v) => applied.push(v), raf: (fn) => { frames.push(fn); return frames.length; }, caf: () => {}, now: () => t });
  motion.to(0.5, true);
  assert.deepEqual(applied, [0.5], 'snapped');
  motion.to(1);
  let last = 0.5;
  for (let i = 0; i < 40 && frames.length; i++) {
    t += 16;
    frames.shift()!();
    assert.ok(applied.at(-1)! >= last && applied.at(-1)! <= 1, `frame ${i}: ${applied.at(-1)!}`);
    last = applied.at(-1)!;
  }
  assert.equal(motion.value, 1, 'there');
  assert.equal(frames.length, 0, '…and the frames stopped');
  motion.to(0);
  t += 16;
  frames.shift()!();
  assert.ok(applied.at(-1)! > 0.5 && applied.at(-1)! < 1, `a third of the way in a frame or so: ${applied.at(-1)!}`);
  assert.ok(Math.abs(1 - applied.at(-1)! - (1 - Math.exp(-16 / TAU_MS))) < 0.01);
});

test('loads: the page being left told at once, taken back when it stays; a slow same-page navigation told until it ends; nothing while the app doesn\'t draw', async () => {
  // The page's listeners, by event (the navigation's as `nav:`), called with stand-ins for their events.
  const handlers: Record<string, ((...args: any[]) => void)[]> = {};
  const win = { addEventListener: (type: string, fn: (...args: any[]) => void) => { (handlers[type] ??= []).push(fn); }, navigation: { transition: null as { finished: Promise<unknown> } | null, addEventListener: (type: string, fn: (...args: any[]) => void) => { (handlers[`nav:${type}`] ??= []).push(fn); } } };
  const said: [string, Record<string, any>][] = [];
  let on = true;
  startLoads({ on: () => on, send: (type, payload) => said.push([type, payload]), win });
  const ev = { defaultPrevented: false, returnValue: '' };
  handlers.beforeunload[0](ev);
  assert.deepEqual(said, [['pageLoading', { on: true, why: 'leaving' }]]);
  handlers.pointerdown[0]();
  assert.deepEqual(said.at(-1), ['pageLoading', { on: false, why: 'leaving' }], 'the person did something there: it stayed');
  // A "Leave page?" prompt: taken back once the event is done.
  handlers.beforeunload[0]({ defaultPrevented: true });
  await elapse(5, 'unexamined: was a fixed wait');
  assert.deepEqual(said.slice(-2), [['pageLoading', { on: true, why: 'leaving' }], ['pageLoading', { on: false, why: 'leaving' }]]);
  let finish: ((value?: unknown) => void) | undefined;
  win.navigation.transition = { finished: new Promise((resolve) => { finish = resolve; }) };
  handlers['nav:navigate'][0]();
  await elapse(TRANSITION_MS + 40, 'TRANSITION_MS, under test');
  assert.deepEqual(said.at(-1), ['pageLoading', { on: true, why: 'navigating' }]);
  finish!();
  await elapse(5, 'unexamined: was a fixed wait');
  assert.deepEqual(said.at(-1), ['pageLoading', { on: false, why: 'navigating' }]);
  on = false;
  const before = said.length;
  handlers.beforeunload[0](ev);
  assert.equal(said.length, before, 'not drawn by the app: nothing');
});

test('a notice\'s values: filled in as plain text, bounded; one missing still reads whole', () => {
  assert.equal(words.fillNotice('{app} x', { app: 'A\u0007pp\n' + 'b'.repeat(80) }).length, 62, 'control characters out, 60 characters at most');
  assert.equal(words.fillNotice('{app} x', {}), 'An app x', 'no name: words still whole');
  assert.equal(words.fillNotice('{app} x', { app: 42 }), 'An app x', 'only a string');
  assert.equal(words.fillNotice('“{space}” y', { space: 'Work\u0007' }), '“Work” y', 'a space\'s name, cleaned the same way');
  assert.equal(words.fillNotice('“{space}” y', {}), '“this space” y');
});

test('the overlay\'s own notice: a theme it couldn\'t draw; the copy can\'t push it, and its buttons stay in the overlay', () => {
  const ran: [string, string][] = [];
  const shown: AppNotice[] = [];
  const sent: [string, Record<string, any>][] = [];
  const n = createAppNotices({ show: (v) => shown.push(v), send: (t, p) => sent.push([t, p]), local: (kind, action) => ran.push([kind, action]), setTimer: () => 0, clearTimer: () => {} });
  assert.equal(n.push({ type: 'notice', kind: 'theme-failed' }), false, 'not the copy\'s to say');
  assert.equal(words.isNoticeAction('theme-failed', 'ok'), false, 'nor its to run');
  assert.equal(n.say('not-responding'), false, 'only the overlay\'s own kinds');
  assert.equal(n.say('theme-failed'), true);
  const v = shown.at(-1)!;
  assert.match(v.text, /couldn’t draw the theme you chose, so it’s using Arcadia/);
  assert.deepEqual(v.actions.map((a) => a.label), ['Settings', 'OK']);
  assert.equal(n.run({ id: v.id, action: 'settings' }), true);
  assert.deepEqual(ran, [['theme-failed', 'settings']]);
  assert.deepEqual(sent, [], 'nothing went to the copy');
});

test('Margin.app\'s own question: restart a Safari the person opened; its buttons the app\'s, and an unanswered one says Not now (its time out, closed, another in its place)', () => {
  assert.deepEqual(words.NOTICES['safari-restart'].actions.map((a) => [a.id, a.label]), [['restart', 'Restart Safari'], ['later', 'Not now']]);
  // (Since 2026-12-23 there's no showing pages in a Safari the person opened: why it has to go is said first.)
  assert.match(words.NOTICES['safari-restart'].text, /^Safari is already open outside Margin\. To show web pages here, Margin has to restart it\./, 'says why it asks');
  assert.match(words.NOTICES['safari-restart'].text, /Safari’s own windows close: .*typed text and downloads are lost/, 'says what\'s lost, never that they reopen');
  assert.match(words.NOTICES['safari-restart'].text, /Your tabs in Margin stay/);
  assert.doesNotMatch(words.NOTICES['safari-restart'].text, /reopen/);
  assert.equal(words.NOTICES['safari-restart'].expires, 'later');
  assert.equal(words.isNoticeAction('safari-restart', 'restart'), false, 'never the copy\'s to run');
  const ran: [string, string][] = [];
  const shown: (AppNotice | null)[] = [];
  const timers: (() => void)[] = [];
  const make = () => createAppNotices({ show: (v) => shown.push(v), send: () => assert.fail('nothing to the copy'), local: (kind, action) => ran.push([kind, action]), setTimer: (fn) => timers.push(fn), clearTimer: () => {} });
  let n = make();
  assert.equal(n.push({ type: 'notice', kind: 'safari-restart' }), false, 'not the copy\'s to say');
  // Its button: that answer, once.
  assert.equal(n.say('safari-restart'), true);
  assert.equal(n.run({ id: shown.at(-1)!.id, action: 'restart' }), true);
  timers.at(-1)!();
  assert.deepEqual(ran, [['safari-restart', 'restart']], 'its time out after an answer says nothing more');
  // Its time out with no answer: Not now.
  ran.length = 0;
  n.say('safari-restart');
  timers.at(-1)!();
  assert.deepEqual(ran, [['safari-restart', 'later']]);
  assert.equal(shown.at(-1), null, 'gone');
  // Closed by the theme's close: Not now.
  ran.length = 0;
  n.say('safari-restart');
  assert.equal(n.run({ id: shown.at(-1)!.id, closed: true }), true);
  assert.deepEqual(ran, [['safari-restart', 'later']]);
  // Another notice in its place: Not now.
  ran.length = 0;
  n.say('safari-restart');
  n.say('theme-failed');
  assert.deepEqual(ran, [['safari-restart', 'later']]);
  // The overlay gone (a new theme's runtime keeps it: `view`; destroyed for good): Not now.
  ran.length = 0;
  n = make();
  n.say('safari-restart');
  n.destroy();
  assert.deepEqual(ran, [['safari-restart', 'later']]);
  // Another notice closed: nothing said for it.
  ran.length = 0;
  n = make();
  n.say('theme-failed');
  assert.equal(n.run({ id: shown.at(-1)!.id, closed: true }), true);
  timers.at(-1)!();
  assert.deepEqual(ran, []);
});

test('Margin.app\'s own: a page\'s browser open outside Margin; its name in the words and on the button, its Quit told with which browser it is, Not now nothing', () => {
  const ran: [string, string, unknown][] = [];
  const shown: (AppNotice | null)[] = [];
  const timers: (() => void)[] = [];
  const n = createAppNotices({ show: (v) => shown.push(v), send: () => assert.fail('nothing to the copy'), local: (kind, action, values) => ran.push([kind, action, values?.id]), setTimer: (fn) => timers.push(fn), clearTimer: () => {} });
  assert.equal(n.push({ type: 'notice', kind: 'browser-outside' }), false, 'not the copy\'s to say');
  assert.equal(words.isNoticeAction('browser-outside', 'quit'), false, 'nor its to run');
  assert.equal(n.say('browser-outside', { browser: 'Brave', id: 'brave' }), true);
  const v = shown.at(-1)!;
  assert.match(v.text, /^Brave is already open outside Margin\. To show its pages here, Margin has to quit it and start its own\./, 'says why');
  assert.match(v.text, /Brave’s own windows close, and typed text and downloads there are lost\. Your tabs in Margin stay\.$/, 'says what\'s lost');
  assert.deepEqual(v.actions.map((a) => [a.id, a.label, a.primary === true]), [['quit', 'Quit Brave', true], ['later', 'Not now', false]]);
  assert.equal(n.run({ id: v.id, action: 'quit' }), true);
  assert.deepEqual(ran, [['browser-outside', 'quit', 'brave']]);
  // Unanswered, or closed: nothing waits on it, so nothing is told.
  ran.length = 0;
  n.say('browser-outside', { browser: 'Chrome', id: 'chrome' });
  timers.at(-1)!();
  n.say('browser-outside', { browser: 'Chrome', id: 'chrome' });
  assert.equal(n.run({ id: shown.at(-1)!.id, closed: true }), true);
  assert.deepEqual(ran, []);
});

test('the app host: the preview card\'s words go to Margin.app in its own window only, its grow\'s end among them', async () => {
  const posted: [string, unknown][] = [];
  const host = createAppHost({ hello: { windowId: 1, host: 'app-window', windows: [] }, post: async (op, arg) => { posted.push([op, arg]); return null; }, warn: () => {} });
  for (const name of ['peek.close', 'peek.back', 'peek.forward', 'peek.grown']) assert.equal(host.perform(name, { stray: 1 }), true, name);
  await Promise.resolve();
  assert.deepEqual(posted.filter(([op]) => op === 'perform'), ['peek.close', 'peek.back', 'peek.forward', 'peek.grown'].map((name) => ['perform', { name, arg: {} }]));
  const browser = createAppHost({ hello: { windowId: 1, windows: [] }, post: async () => null, warn: () => {} });
  assert.equal(browser.perform('peek.grown', {}), false, 'over a browser: no card to grow');
});
