// What a page says of whether it may lose its page (background/sleep.ts sleepInPage, pageAnswer, mayLose: Margin.app's
// item windows' cap, `hostMayClose`), the never-sleep list and an earlier build's sleep page (shared/sleep.ts), against
// a fake of Safari's API. The copy's own sleep pass went with its own spaces (the TS copy's retirement, step f).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser } from './fake-browser.ts';

const BASE = 'safari-web-extension://test/';

// tabs: id → { id, url, active, windowId, status, audible, title }. `page(tabId)`:
// what sleepInPage answers there (null: no page, its script fails; 'never':
// no answer at all).
type Answer = { ok: boolean, why?: string, judged?: string, foreign?: number } | 'never' | null;
// A frame's row (WebKit's has `error` for a frame it can't run in).
type FrameRow = { frameId: number, result: unknown, error?: string };
const fake = {
  tabs: new Map(),
  updates: [] as { id: number, change: Parameters<MarginBrowserApi['tabs']['update']>[1] }[],
  removed: [] as number[],
  scripts: [] as { tabId: number, func: string, args?: any[], allFrames: boolean }[],
  local: {} as Record<string, any>, // stored JSON
  session: {} as Record<string, any>,
  page: (() => ({ ok: true, judged: 'margin' })) as (tabId: number, args?: any[]) => Answer,
  // The page's other frames' answers (executeScript's rows), when every frame is asked.
  frames: (() => []) as (tabId: number) => FrameRow[],
  // Before a page answers (the ask under way).
  asking: (async () => {}) as (tabId: number) => Promise<void>,
  noAllFrames: false,
  denied: new Set<string>(),
};
globalThis.chrome = fakeBrowser({
  runtime: { id: 'test', getURL: (path) => `${BASE}${path}`, getManifest: () => ({ version: '0' }), sendMessage: async () => undefined },
  // (Asked by origin.)
  permissions: { contains: async ({ origins: [o] }: { origins: string[] }) => ![...fake.denied].some((d) => o.includes(d)) },
  tabs: {
    get: async (id) => {
      const tab = fake.tabs.get(id);
      if (!tab) throw new Error('no tab');
      return { ...tab };
    },
    update: async (id, change) => {
      fake.updates.push({ id, change });
      const tab = fake.tabs.get(id);
      if (!tab) throw new Error('no tab');
      if (change.url) Object.assign(tab, { url: change.url, status: 'complete' });
      return { ...tab };
    },
    remove: async (id) => {
      if (!fake.tabs.has(id)) throw new Error('no tab');
      fake.removed.push(id as number); // (one at a time here)
      fake.tabs.delete(id);
    },
    query: async () => [...fake.tabs.values()].map((t) => ({ ...t })),
    sendMessage: async () => undefined,
    reload: async () => {},
  },
  scripting: {
    executeScript: async ({ target, func, args }) => {
      fake.scripts.push({ tabId: target.tabId, func: func?.name ?? 'files', args, allFrames: !!target.allFrames });
      if (func?.name !== 'sleepInPage') return [{ result: true }];
      if (target.allFrames && fake.noAllFrames) throw new Error('allFrames not supported');
      await fake.asking(target.tabId);
      const answer = fake.page(target.tabId, args);
      if (answer === 'never') return new Promise(() => {});
      if (answer == null) throw new Error('Could not execute script on this tab');
      const top = { frameId: 0, result: { top: true, ...answer } };
      return target.allFrames ? [top, ...fake.frames(target.tabId)] : [top];
    },
  },
  storage: {
    local: {
      get: async (keys) => (keys == null ? { ...fake.local } : Object.fromEntries(([] as string[]).concat(keys).filter((k) => k in fake.local).map((k) => [k, structuredClone(fake.local[k])]))),
      set: async (items) => { Object.assign(fake.local, structuredClone(items)); },
    },
    session: {
      // (Session storage asked by key.)
      get: async (keys) => Object.fromEntries(([] as string[]).concat(keys as string | string[]).filter((k) => k in fake.session).map((k) => [k, structuredClone(fake.session[k])])),
      set: async (items) => { Object.assign(fake.session, structuredClone(items)); },
    },
  },
});


const S = await import('../extension/shared/sleep.ts');
const M = await import('../extension/state/model.ts');
const { oldOwnPageAddress } = await import('../extension/background/cut-off.ts');
const { mayLose, sleepInPage, setSleepTiming } = await import('../extension/background/sleep.ts');
const { decided, mutate } = await import('../extension/background/store.ts');
setSleepTiming({ askMs: 150 });

// ---- a tab an earlier build left on Margin's sleep page (shared/sleep.ts) --------------

// That build's sleep page's address for a page (its `k` was the sleep's key).
const oldAt = (url: string, { title = 'Page', base = BASE } = {}) => `${base}sleep/sleep.html?${new URLSearchParams({ u: url, t: title, k: 'k9' })}`;

test('an earlier build\'s sleep page: known by its path at any copy\'s address; only a web page\'s address is taken from it', () => {
  assert.deepEqual(S.oldSleepPage(oldAt('https://mail.example.com/inbox?q=a b&x=1#top', { title: 'Inbox (3)' })), { url: 'https://mail.example.com/inbox?q=a%20b&x=1#top', title: 'Inbox (3)' });
  assert.equal(S.oldSleepPage(oldAt('https://a.test/', { base: 'safari-web-extension://another-copy/' }))?.url, 'https://a.test/', 'an earlier copy\'s address');
  assert.equal(S.oldSleepPage('chrome-extension://abc/sleep/sleep.html?u=https://a.test/')?.url, 'https://a.test/');
  for (const not of ['https://example.com/sleep/sleep.html?u=https://a.test/', `${BASE}newtab/newtab.html`, `${BASE}sleep/other.html`, 'about:blank', '', null, undefined, 'not a url']) assert.equal(S.oldSleepPage(not), null, String(not));
  for (const bad of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', oldAt('https://a.test/'), 'chrome://settings', '', '/relative']) {
    assert.equal(S.oldSleepPage(oldAt(bad))?.url, null, `never ${bad}`);
  }
  assert.equal(S.oldSleepPage(`${BASE}sleep/sleep.html`)?.url, null, 'no address at all');
});

// ---- sites that never sleep -------------------------------------------------------

test('typed sites: a mail address, an incomplete number and empty labels never turn into other sites', () => {
  const wrong = ['me@example.org', '1.2:443', 'https://1.2', 'file://a.example', '.example.net', 'test..a.example', 'a-.example'];
  const typed = S.typedSites([...wrong, 'https://example.org/@me', '10.0.0.1:8080', '[::1]', '*.work.example', 'http://wiki'].join(', '));
  assert.deepEqual(S.typedSites('1.2', ['1.0.0.2']).wrong, ['1.2']);
  assert.deepEqual(typed, { sites: ['example.org', '10.0.0.1', '[::1]', 'work.example', 'wiki'], wrong, ports: ['10.0.0.1'] });
});

test('never-sleep list: what\'s typed is read generously, and a host matches itself and its subdomains, never a name that only ends the same', () => {
  assert.deepEqual(S.siteList('Mail.Google.com\nhttps://www.youtube.com/watch?v=1, *.slack.com  example.org:8080\n\nnot_a_host!\nexample.org'), ['mail.google.com', 'youtube.com', 'slack.com', 'example.org']);
  assert.deepEqual(S.siteList(['a.test', 'A.TEST', null, '', 'http://[::1]:8080/']), ['a.test', '[::1]']);
  const sites = S.siteList('youtube.com mail.google.com');
  assert.equal(S.neverSleeps('https://youtube.com/', sites), true);
  assert.equal(S.neverSleeps('https://www.youtube.com/watch', sites), true);
  assert.equal(S.neverSleeps('https://m.youtube.com./', sites), true);
  assert.equal(S.neverSleeps('https://notyoutube.com/', sites), false);
  assert.equal(S.neverSleeps('https://youtube.com.evil.test/', sites), false);
  assert.equal(S.neverSleeps('https://mail.google.com/mail/u/0', sites), true);
  assert.equal(S.neverSleeps('https://docs.google.com/', sites), false, 'only the subdomain given');
  assert.equal(S.neverSleeps('https://a.test/', []), false);
  assert.equal(S.neverSleeps('garbage', sites), false);
  assert.deepEqual(M.normalizeState({ settings: { neverSleepSites: ' A.test\n' } }).settings.neverSleepSites, ['a.test'], 'stored text read as a list');
  assert.deepEqual(M.normalizeState({}).settings.neverSleepSites, []);
  assert.equal(M.normalizeState({}).settings.sleepAfterHours, 4, 'four hours by default');
});

test('an earlier copy\'s sleep page isn\'t moved to this copy\'s (there\'s none: background/tabs.ts loads its tab at its page\'s address); the new-tab page is', () => {
  assert.equal(oldOwnPageAddress(oldAt('https://a.test/?q=1', { base: 'safari-web-extension://old-copy/' }), BASE), null);
  assert.equal(oldOwnPageAddress('safari-web-extension://old-copy/newtab/newtab.html', BASE), `${BASE}newtab/newtab.html?again`, 'the new-tab page as before');
});


// ---- whether a page may lose its page (background/sleep.ts mayLose) --------------------------------

async function setUp(tabs: any[], settings: Record<string, any> = {}) {
  fake.tabs = new Map(tabs.map((t) => [t.id, { windowId: 1, status: 'complete', active: false, audible: false, title: `T${t.id}`, ...t }]));
  fake.updates = [];
  fake.removed = [];
  fake.scripts = [];
  fake.page = () => ({ ok: true, judged: 'margin' });
  fake.frames = () => [];
  fake.asking = async () => {};
  fake.noAllFrames = false;
  fake.denied = new Set();
  await decided();
  await mutate((s) => ({ ...s, settings: { ...s.settings, neverSleepSites: [], ...settings } }));
}

test('every frame of the page asked: text or media in another site\'s frame (a comment box, a form, a payment\'s), or a frame of another site that gave no answer, keeps its page; the page\'s own checks are its top frame\'s', async () => {
  await setUp([2, 3, 4, 5, 6, 7, 8].map((id) => ({ id, url: `https://f${id}.test/` })));
  // A frame of another site (its parent can't look into it), and WebKit's error for a frame it has no access to.
  const other = (result: Record<string, unknown>) => ({ frameId: 9, result: { top: false, apart: true, foreign: 0, ...result } });
  const noAccess = { frameId: 10, result: null, error: 'Failed to execute script. Extension does not have access to this frame.' };
  const frames: Record<number, FrameRow[]> = {
    2: [other({ ok: false, why: 'edited', judged: 'frame' })],
    3: [noAccess], // (a data: frame: the top frame couldn't look into it)
    4: [other({ ok: true, judged: 'frame' })],
    5: [other({ ok: false, why: 'playing' })],
    6: [other({ ok: true, judged: 'frame' })],
    7: [other({ ok: true, judged: 'frame' }), noAccess], // (an empty frame of the page's own site, looked into from the top)
    8: [], // (a browser that skips a frame it can't run in)
  };
  fake.frames = (tabId) => frames[tabId] ?? [];
  fake.page = (tabId) => (tabId === 6 ? { ok: false, why: 'moved' } : { ok: true, judged: 'margin', foreign: 1 });
  const said: Record<number, unknown> = {};
  for (const id of [2, 3, 4, 5, 6, 7, 8]) said[id] = await mayLose(id);
  assert.deepEqual(said, {
    2: { ok: false, why: 'edited' }, 3: { ok: false, why: 'frame unknown' }, 4: { ok: true }, 5: { ok: false, why: 'playing' },
    6: { ok: false, why: 'moved' }, 7: { ok: true }, 8: { ok: false, why: 'frame unknown' },
  });
  const asked = fake.scripts.filter((x) => x.func === 'sleepInPage');
  assert.equal(asked.length, 7);
  assert.ok(asked.every((x) => x.allFrames), 'every frame asked');
  assert.deepEqual([fake.updates, fake.removed], [[], []], 'nothing closed by asking');
});

test('a browser that won\'t run the check in every frame: asked in the top frame alone, and a page with frames it can\'t look into is kept', async () => {
  await setUp([{ id: 2, url: 'https://framed.test/' }, { id: 3, url: 'https://plain.test/' }]);
  fake.noAllFrames = true;
  fake.page = (tabId) => ({ ok: true, judged: 'margin', foreign: tabId === 2 ? 1 : 0 });
  assert.deepEqual(await mayLose(2), { ok: false, why: 'frame unknown' });
  assert.deepEqual(await mayLose(3), { ok: true });
  assert.deepEqual(fake.scripts.filter((x) => x.func === 'sleepInPage').map((x) => [x.tabId, x.allFrames]), [[2, true], [2, false], [3, true], [3, false]]);
});

test('sleepInPage: only a hidden page at the same address with nothing typed (Margin\'s watch, or a generous look at the page without it) and nothing playing; another site\'s frame: nothing typed or playing there, its address its own; the top frame counts the frames it can\'t look into', () => {
  const was = { document: globalThis.document, location: globalThis.location, navigator: globalThis.navigator, Margin: globalThis.Margin, window: globalThis.window };
  try {
    const el = (props: Record<string, unknown>) => ({ value: '', textContent: '', paused: true, ended: false, isContentEditable: false, options: [], checked: false, defaultChecked: false, ...props });
    // `frame`: run in a frame of another site (window.top isn't this window); `frames`: the page's own iframes.
    const page = ({ hidden = true, href = 'https://a.test/', fields = [], media = [], edits = undefined, late = false, frame = false, frames = [] }: { hidden?: boolean, href?: string, fields?: unknown[], media?: unknown[], edits?: boolean, late?: boolean, frame?: boolean | 'same', frames?: unknown[] } = {}) => {
      // A page as sleepInPage reads it.
      globalThis.document = { visibilityState: hidden ? 'hidden' : 'visible', querySelectorAll: (sel: string) => (sel.startsWith('audio') ? media : sel.startsWith('textarea') ? fields : sel.startsWith('iframe') ? frames : []), fullscreenElement: null } as unknown as Document;
      Object.defineProperty(globalThis, 'location', { value: { href }, configurable: true, writable: true });
      Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
      const win: { frameElement: {} | null, top?: unknown } = { frameElement: frame === 'same' ? {} : null };
      win.top = frame ? {} : win;
      globalThis.window = win as unknown as typeof window;
      globalThis.Margin = (edits === undefined ? undefined : { content: { edits: Object.assign(() => edits, { late }) } }) as typeof Margin; // (none: no Margin in the page)
    };
    const until = Date.now() + 1000;
    page();
    assert.deepEqual(sleepInPage('https://a.test/', until), { ok: true, judged: 'page', top: true, foreign: 0 });
    page({ edits: false, fields: [el({ value: 'set by the page' })] });
    assert.deepEqual(sleepInPage('https://a.test/', until), { ok: true, judged: 'margin', top: true, foreign: 0 }, 'Margin\'s watch: the page\'s own values aren\'t a draft');
    page({ edits: false, late: true });
    assert.equal(sleepInPage('https://a.test/', until).judged, 'margin-late', 'a watch started late says so');
    page({ edits: true });
    assert.equal(sleepInPage('https://a.test/', until).why, 'edited');
    page({ fields: [el({ value: 'typed' })] });
    assert.equal(sleepInPage('https://a.test/', until).why, 'edited', 'no watch (an earlier copy): any text counts');
    page({ hidden: false });
    assert.equal(sleepInPage('https://a.test/', until).why, 'shown');
    page({ href: 'https://a.test/elsewhere' });
    assert.equal(sleepInPage('https://a.test/', until).why, 'moved');
    page({ media: [el({ paused: false })] });
    assert.equal(sleepInPage('https://a.test/', until).why, 'playing');
    page();
    assert.equal(sleepInPage('https://a.test/', Date.now() - 1).why, 'late');
    page({ edits: false, frames: [{ contentDocument: null }, { get contentDocument() { throw new Error('cross-origin'); } }] });
    assert.equal(sleepInPage('https://a.test/', until).foreign, 2, 'two frames of other sites');
    // In another site's frame: its own address, no watch of Margin's (any text counts).
    page({ frame: true, href: 'https://comments.test/embed', fields: [el({ value: 'a reply' })] });
    assert.deepEqual(sleepInPage('https://a.test/', until), { ok: false, why: 'edited', judged: 'frame', top: false });
    page({ frame: 'same', href: 'about:blank' });
    assert.equal(sleepInPage('https://a.test/', until).apart, false, 'a frame its parent looks into');
    page({ frame: true, href: 'https://comments.test/embed', edits: false, fields: [el({ value: 'a reply' })] });
    assert.equal(sleepInPage('https://a.test/', until).why, 'edited', 'a frame never takes the top frame\'s watch');
    page({ frame: true, href: 'https://video.test/embed', media: [el({ paused: false })] });
    assert.deepEqual(sleepInPage('https://a.test/', until), { ok: false, why: 'playing', top: false });
    page({ frame: true, href: 'https://ads.test/', frames: [{ contentDocument: null }] });
    assert.deepEqual(sleepInPage('https://a.test/', until), { ok: true, judged: 'frame', top: false, foreign: 1, apart: true }, 'another site\'s frame, with one of its own it can\'t look into');
  } finally {
    globalThis.document = was.document;
    Object.defineProperty(globalThis, 'location', { value: was.location, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'navigator', { value: was.navigator, configurable: true, writable: true });
    globalThis.Margin = was.Margin;
    globalThis.window = was.window;
  }
});

test('a page Margin.app would close past its windows\' cap is let go only as sleep would let it: never a site on the never list (the app\'s, or the copy\'s), nothing playing, nothing typed and not sent; shown or not (its window parked out of sight)', async () => {
  const { mayLose } = await import('../extension/background/sleep.ts');
  const tabs = [
    { id: 1, url: 'https://kept.test/' },
    { id: 2, url: 'https://sound.test/', audible: true },
    { id: 3, url: 'https://draft.test/' },
    { id: 4, url: 'https://video.test/' },
    { id: 5, url: 'https://plain.test/' },
    { id: 6, url: 'https://quiet.test/' },
    { id: 7, url: 'https://denied.test/' },
  ];
  await setUp(tabs, { neverSleepSites: ['kept.test'] });
  fake.denied = new Set(['denied.test']);
  const answers: Record<number, Answer> = { 3: { ok: false, why: 'edited', judged: 'margin' }, 4: { ok: false, why: 'playing' }, 6: 'never' };
  fake.page = (tabId, args) => (args?.[2] !== true ? { ok: false, why: 'shown' } : tabId in answers ? answers[tabId] : { ok: true });
  assert.deepEqual(await mayLose(1), { ok: false, why: 'never sleeps' }, 'the copy\'s own list');
  assert.deepEqual(await mayLose(5, ['plain.test']), { ok: false, why: 'never sleeps' }, 'the list the app sent');
  assert.deepEqual(await mayLose(2), { ok: false, why: 'playing' });
  assert.deepEqual(await mayLose(3), { ok: false, why: 'edited' }, 'a draft kept');
  assert.deepEqual(await mayLose(4), { ok: false, why: 'playing' });
  assert.deepEqual(await mayLose(5), { ok: true }, 'shown or not: asked in any visibility');
  assert.deepEqual(await mayLose(6), { ok: false, why: 'no answer' }, 'no answer in time: kept');
  assert.deepEqual(await mayLose(7), { ok: false, why: 'no access' }, 'its page can\'t be asked: kept');
  assert.deepEqual(await mayLose(99), { ok: true, why: 'gone' }, 'no tab: nothing to lose');
  assert.deepEqual([fake.updates, fake.removed], [[], []], 'nothing closed by asking');
});
