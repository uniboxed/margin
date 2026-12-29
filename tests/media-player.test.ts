// The background mini player (M2.4): the rule for what it shows (shared/media.ts), the copy's sources and their
// pushes (background/media.ts: a tab closed goes, the 30 s pause grace on a fake clock and timer, the artwork read in
// the background and never waited for), a page's report and buttons (content/media.ts, on a stand-in document),
// Margin.app's `hostMedia` (background/hosted.ts). The library's `mediaControl` is margin-core's (tests/fixtures/library,
// its Rust tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../extension/state/model.ts';
import { plainState } from './ui/plain-state.ts';
import { PAUSE_GRACE_MS, selectBackgroundMedia, type MediaSource } from '../extension/shared/media.ts';
import { ARTWORK, createArtworkCache, createMediaHub, createMediaRegistry, loadArtwork, type MediaPushSource } from '../extension/background/media.ts';
import { applyMediaCommand, snapshotMedia, startMedia } from '../extension/content/media.ts';
import { createHostedTabs } from '../extension/background/hosted.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { tick } from './support/wait.ts';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// A clock and a timer the test turns.
function fakeTime(start = 10_000) {
  let clock = start;
  let pending: { fn: () => void, at: number, id: number } | null = null;
  let ids = 0;
  return {
    now: () => clock,
    timers: {
      set: (fn: () => void, ms: number) => { pending = { fn, at: clock + ms, id: ++ids }; return pending.id; },
      clear: (id: unknown) => { if (pending?.id === id) pending = null; },
    },
    get pending() { return pending; },
    advance(ms: number) {
      clock += ms;
      while (pending && pending.at <= clock) { const p = pending; pending = null; p.fn(); }
    },
  };
}

test('mini player: the tab in front never shows; a background one does (the state\'s audible tabs, the extension\'s own UI)', () => {
  // Tab 1 plays, tab 2 doesn't; `front` the one in front of window 1.
  const state = (front: number) => plainState({
    windows: { 1: 'personal' },
    tabs: [
      { id: 1, index: 0, active: front === 1, audible: true, url: 'https://youtube.com/watch?v=1', title: 'Lo-fi Beats', lastActive: 1000 },
      { id: 2, index: 1, active: front === 2, audible: false, url: 'https://docs.example/', title: 'Docs', lastActive: 1000 },
    ],
  });
  let s = state(1);
  assert.equal(buildViewModel({ state: s, ui: { windowId: 1, tabId: 1 }, now: 2000 }).media, null, 'the playing tab in front: no mini player');
  s = state(2);
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 2 }, now: 2000 });
  assert.equal(vm.media?.tabId, 1);
  assert.equal(vm.media?.title, 'Lo-fi Beats');
  assert.deepEqual([vm.media?.playing, vm.media?.paused], [true, false]);
});

test('mini player: Margin.app\'s sources (a list, by the UI\'s numbers): the one in front skipped, playing before paused, artwork only as a data URL', () => {
  const s = plainState({ windows: { 1: 'personal' }, tabs: [{ id: 3, index: 0, active: true, url: 'https://music.example/', title: 'Music', lastActive: 1000 }] });
  const src = (tabId: number, extra: Partial<MediaSource> = {}): MediaSource => ({ id: `tab:${tabId}`, source: 'tab', tabId, title: `T${tabId}`, subtitle: '', playing: true, muted: false, updatedAt: 1000, pausedAt: null, ...extra });
  const media = [src(3, { updatedAt: 3000 }), src(4, { playing: false, pausedAt: 1500, updatedAt: 2500 }), src(5, { updatedAt: 1200, artwork: PNG }), src(6, { artwork: 'https://x.example/a.jpg' })];
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 3, media }, now: 2000 });
  assert.equal(vm.media?.tabId, 5, 'the tab in front (3) skipped; playing (5, 6) before paused (4); the newest first');
  assert.equal(vm.media?.artwork, PNG);
  // Under the pointer (or the keys) they stay as they were drawn: one paused there is played again at the same spot.
  const order = (mediaOrder: string[] | null) => buildViewModel({ state: s, ui: { windowId: 1, tabId: 3, theme: { id: 'arcadia' }, media, mediaOrder } as never, now: 2000 }).mediaDeck.map((m) => m.tabId);
  assert.deepEqual([order(null), order(['tab:4', 'tab:5']), order(['tab:9'])], [[5, 6, 4], [4, 5, 6], [5, 6, 4]], 'one that starts meanwhile after them');
  const only6 = buildViewModel({ state: s, ui: { windowId: 1, tabId: 3, media: [src(6, { artwork: 'https://x.example/a.jpg' })] }, now: 2000 });
  assert.equal(only6.media?.artwork, null, 'an address never reaches the theme: only a data URL');
  const paused = buildViewModel({ state: s, ui: { windowId: 1, tabId: 3, media: [src(4, { playing: false, pausedAt: 1000 })] }, now: 1000 + PAUSE_GRACE_MS });
  assert.equal(paused.media?.paused, true, 'paused: still there at 30 s');
  assert.equal(buildViewModel({ state: s, ui: { windowId: 1, tabId: 3, media: [src(4, { playing: false, pausedAt: 1000 })] }, now: 1001 + PAUSE_GRACE_MS }).media, null, '…gone after');
  assert.equal(PAUSE_GRACE_MS, 30_000);
  assert.equal(selectBackgroundMedia([src(3)], { activeTabId: 3 }), null);
  // Every page in sight, a split's panes, not only the one with the focus.
  assert.equal(selectBackgroundMedia([src(3)], { activeTabId: 2, activeTabIds: [2, 3] }), null);
  assert.equal(selectBackgroundMedia([src(3)], { activeTabIds: [2] })?.tabId, 3);
});

test('mini player: the copy\'s sources: a report pushed for its tab\'s window with its item; paused, 30 s on one timer, then gone; nothing scheduled while nothing is paused', () => {
  const t = fakeTime();
  const pushed: { windowId: number, sources: MediaPushSource[] }[] = [];
  const hub = createMediaHub({ push: (windowId, msg) => pushed.push({ windowId, sources: msg.sources }), itemOf: (id) => (id === 7 ? 't-item7' : null), now: t.now, timers: t.timers, artwork: async () => null });
  hub.report({ id: 7, windowId: 90, url: 'https://music.example/', title: 'Tab title' }, { playing: true, title: 'Song', artist: 'Band' });
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].windowId, 90);
  assert.deepEqual({ ...pushed[0].sources[0], updatedAt: 0 }, { tabId: 7, itemId: 't-item7', url: 'https://music.example/', title: 'Song', subtitle: 'Band', artwork: null, playing: true, video: false, muted: false, canPrev: false, canNext: false, updatedAt: 0, pausedAt: null });
  assert.equal(hub.timerSet, false, 'playing: no timer');
  hub.report({ id: 7, windowId: 90 }, { playing: true, title: 'Song', artist: 'Band' });
  assert.equal(pushed.length, 1, 'the same again: not pushed again');
  t.advance(1000);
  hub.report({ id: 7, windowId: 90 }, { playing: false, title: 'Song', artist: 'Band' });
  assert.equal(pushed.length, 2);
  assert.equal(pushed[1].sources[0].pausedAt, 11_000);
  assert.equal(hub.timerSet, true, 'paused: one timer, for its grace');
  t.advance(PAUSE_GRACE_MS - 1000);
  assert.equal(pushed.length, 2, 'still there within 30 s');
  t.advance(2000);
  assert.deepEqual(pushed.at(-1), { windowId: 90, sources: [] }, 'after 30 s: gone, its window told');
  assert.equal(hub.timerSet, false, 'nothing paused: no timer');
  assert.equal(hub.list().length, 0);
  // (A report of a page paused that never played: nothing.)
  hub.report({ id: 8, windowId: 90 }, { playing: false });
  assert.equal(pushed.length, 3);
});

test('mini player: a tab closed or its page left goes at once; its mute and Safari\'s audible as they change', () => {
  const t = fakeTime();
  const pushed: { windowId: number, sources: MediaPushSource[] }[] = [];
  const hub = createMediaHub({ push: (windowId, msg) => pushed.push({ windowId, sources: msg.sources }), now: t.now, timers: t.timers, artwork: async () => null });
  hub.report({ id: 1, windowId: 5 }, { playing: true, title: 'A' });
  hub.report({ id: 2, windowId: 5 }, { playing: true, title: 'B' });
  hub.muted(2, true);
  assert.equal(pushed.at(-1)?.sources.find((s) => s.tabId === 2)?.muted, true, 'muted (Margin\'s mute: tabs.update): said');
  hub.remove(2);
  assert.deepEqual(pushed.at(-1)?.sources.map((s) => s.tabId), [1], 'closed: gone at once, no grace');
  hub.remove(1);
  assert.deepEqual(pushed.at(-1), { windowId: 5, sources: [] });
  const count = pushed.length;
  hub.remove(1);
  assert.equal(pushed.length, count, 'gone already: nothing said');
  // Safari hears a tab playing whose page said nothing (an Audio() never in the page, a frame): a source of its own.
  hub.audible({ id: 3, windowId: 5, url: 'https://www.radio.example/live', title: 'Radio', audible: true });
  assert.deepEqual(pushed.at(-1)?.sources.map((s) => [s.tabId, s.title, s.subtitle, s.playing]), [[3, 'Radio', 'radio.example', true]]);
  hub.audible({ id: 3, windowId: 5, title: 'Radio', audible: false });
  assert.equal(pushed.at(-1)?.sources[0].playing, false, 'silent: paused, in its grace');
  // A page's own report is the source after that: Safari's audible no longer changes it.
  hub.report({ id: 3, windowId: 5 }, { playing: true, title: 'Show' });
  hub.audible({ id: 3, windowId: 5, title: 'Radio', audible: false });
  assert.equal(pushed.at(-1)?.sources[0].title, 'Show');
  assert.equal(pushed.at(-1)?.sources[0].playing, true);
  // The link back: every window with sources told again.
  const before = pushed.length;
  hub.tellAll();
  assert.equal(pushed.length, before + 1);
});

test('mini player: a tab in another window (an item\'s, made anew with its browser\'s toolbar): told there with its item, then its old window has none', () => {
  const pushes: any[] = [];
  const hub = createMediaHub({ push: (w, m) => { pushes.push([w, m.sources.map((x) => [x.tabId, x.itemId, x.playing])]); }, itemOf: () => 'i1', artwork: async () => null });
  hub.report({ id: 1, windowId: 10, url: 'https://a.example/', title: 'A' }, { playing: true });
  pushes.length = 0;
  hub.moved(1, 11);
  assert.deepEqual(pushes, [[11, [[1, 'i1', true]]], [10, []]]);
  // There already, a tab that plays nothing, no window said: nothing.
  hub.moved(1, 11);
  hub.moved(2, 12);
  hub.moved(1, undefined);
  assert.equal(pushes.length, 2);
  // Its mute since is said for the window it's in.
  hub.muted(1, true);
  assert.equal(pushes.at(-1)![0], 11);
});

test('mini player: artwork from an address is read in the background, never waited for, kept per address (the last 16)', async () => {
  const t = fakeTime();
  const pushed: MediaPushSource[][] = [];
  const asked: string[] = [];
  let release: (v: string | null) => void = () => {};
  const hub = createMediaHub({
    push: (_, msg) => pushed.push(msg.sources), now: t.now, timers: t.timers,
    artwork: (url) => { asked.push(url); return new Promise((r) => { release = r; }); },
  });
  hub.report({ id: 1, windowId: 5 }, { playing: true, title: 'A', artworkUrl: 'https://img.example/a.jpg' });
  assert.equal(pushed.length, 1, 'pushed at once…');
  assert.equal(pushed[0][0].artwork, null, '…without the artwork');
  hub.report({ id: 1, windowId: 5 }, { playing: true, title: 'A2', artworkUrl: 'https://img.example/a.jpg' });
  assert.deepEqual(asked, ['https://img.example/a.jpg'], 'asked once while it\'s being made');
  release(PNG);
  await tick();
  assert.equal(pushed.at(-1)?.[0].artwork, PNG, 'then again with it');
  hub.report({ id: 2, windowId: 5 }, { playing: true, title: 'B', artworkUrl: 'https://img.example/a.jpg' });
  assert.equal(pushed.at(-1)?.find((s) => s.tabId === 2)?.artwork, PNG, 'kept: another tab with the same artwork has it at once');
  assert.equal(asked.length, 1);
  // Never an address it may not read.
  for (const bad of ['http://img.example/a.jpg', 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html;base64,PGI+']) {
    hub.report({ id: 3, windowId: 5 }, { playing: true, title: 'C', artworkUrl: bad });
    assert.equal(asked.length, 1, bad);
  }
  // The cache: the newest `keep` only.
  const cache = createArtworkCache({ load: async (u) => `data:image/png;base64,${u.length}`, keep: 2 });
  for (const u of ['https://a/1', 'https://a/22', 'https://a/333']) await cache.want(u);
  assert.equal(cache.size, 2);
  assert.equal(cache.get('https://a/1'), undefined, 'the oldest went');
  assert.equal(ARTWORK.keep, 16);
});

test('mini player: loadArtwork: https or an image data URL only, no cookies, an image only, not too big; a small one as it is where nothing can draw', async () => {
  const g = globalThis as any;
  const realFetch = g.fetch;
  const asked: { url: string, init: any }[] = [];
  try {
    g.fetch = async (url: string, init: any) => {
      asked.push({ url, init });
      if (url.includes('page')) return new Response('<html>', { headers: { 'content-type': 'text/html' } });
      if (url.includes('huge')) return new Response(new Blob([new Uint8Array(ARTWORK.maxBytes + 1)], { type: 'image/png' }));
      if (url.includes('gone')) return new Response('', { status: 404 });
      return realFetch(PNG);
    };
    assert.equal(await loadArtwork('http://img.example/a.png'), null);
    assert.equal(asked.length, 0, 'http never fetched');
    assert.match(await loadArtwork('https://img.example/a.png') ?? '', /^data:image\/png;base64,/);
    assert.equal(asked[0].init.credentials, 'omit', 'no cookies');
    assert.equal(asked[0].init.referrerPolicy, 'no-referrer');
    assert.equal(await loadArtwork('https://img.example/page'), null, 'not an image');
    assert.equal(await loadArtwork('https://img.example/huge'), null, 'too big');
    assert.equal(await loadArtwork('https://img.example/gone'), null);
    assert.equal(await loadArtwork(PNG), PNG, 'a page\'s own data URL');
  } finally {
    g.fetch = realFetch;
  }
});

// ---- the page's side (content/media.ts), on a stand-in document ----

function fakeDoc({ media = [] as any[], buttons = [] as { label: string, disabled?: boolean }[], metadata = null as any } = {}) {
  const listeners = new Map<string, Set<(e: any) => void>>();
  const clicks: string[] = [];
  const btns = buttons.map((b) => ({ getAttribute: (n: string) => (n === 'aria-label' ? b.label : null), disabled: !!b.disabled, hidden: false, click: () => clicks.push(b.label) }));
  const doc: any = {
    title: 'Page title',
    defaultView: { navigator: { mediaSession: { metadata } } },
    querySelectorAll: (sel: string) => (sel.startsWith('audio') ? media : sel.startsWith('button') ? btns : []),
    addEventListener: (type: string, fn: any) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(fn); },
    removeEventListener: (type: string, fn: any) => listeners.get(type)?.delete(fn),
    fire: (type: string, target: any) => { for (const fn of listeners.get(type) ?? []) fn({ type, target }); },
    listeners, clicks,
  };
  return doc;
}
const element = (playing: boolean) => ({ localName: 'video', paused: !playing, ended: false, muted: false, volume: 1, readyState: 4, duration: 200, currentTime: 50, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } });

test('mini player: a page\'s report: its element and Media Session (title, artist, the largest https artwork), its own Next button; nothing while nothing played', () => {
  const v = element(true);
  const doc = fakeDoc({ media: [v], buttons: [{ label: 'Next page' }, { label: 'Next (SHIFT+n)' }, { label: 'Skip ad' }], metadata: { title: 'Song', artist: 'Band', artwork: [{ src: 'https://i.example/96.jpg', sizes: '96x96' }, { src: 'https://i.example/512.jpg', sizes: '512x512' }, { src: 'http://i.example/1024.jpg', sizes: '1024x1024' }] } });
  assert.deepEqual(snapshotMedia(doc), { playing: true, video: false, muted: false, title: 'Song', artist: 'Band', artworkUrl: 'https://i.example/512.jpg', canPrev: true, canNext: true });
  assert.equal(applyMediaCommand(doc, 'next'), true);
  assert.deepEqual(doc.clicks, ['Next (SHIFT+n)'], 'only a button labelled Next: never "Next page" or "Skip ad"');
  assert.equal(applyMediaCommand(doc, 'prev'), true);
  assert.equal(v.currentTime, 0, 'no Previous button: the track from its start');
  assert.equal(applyMediaCommand(doc, 'toggle'), true);
  assert.equal(v.paused, true);
  const none = fakeDoc({ buttons: [{ label: 'Next' }] });
  assert.equal(snapshotMedia(none).canNext, false, 'no media: its buttons aren\'t looked at');
});

test('mini player: a page\'s reports: on media events only (one capturing listener each, no polling), coalesced, the same never twice; started while playing, said at once', () => {
  const timers: (() => void)[] = [];
  const setTimer = (fn: () => void) => { timers.push(fn); return timers.length; };
  const run = () => { while (timers.length) timers.shift()!(); };
  const v = element(false);
  const doc = fakeDoc({ media: [v] });
  const sent: any[] = [];
  const w = startMedia({ doc, send: (r) => sent.push(r), setTimer, clearTimer: () => {} });
  assert.deepEqual([...doc.listeners.keys()].sort(), ['emptied', 'ended', 'loadedmetadata', 'pause', 'play', 'playing', 'volumechange']);
  assert.equal(timers.length, 0, 'nothing playing as it starts: nothing scheduled');
  doc.fire('loadedmetadata', v);
  run();
  assert.equal(sent.length, 0, 'never played: nothing said');
  v.paused = false;
  doc.fire('play', v); doc.fire('playing', v); doc.fire('volumechange', v);
  assert.equal(timers.length, 1, 'a burst: one report');
  run();
  assert.equal(sent.length, 1);
  doc.fire('playing', v);
  run();
  assert.equal(sent.length, 1, 'nothing changed: not said again');
  doc.fire('play', { localName: 'div' });
  assert.equal(timers.length, 0, 'not a media element: nothing');
  assert.equal(w.command('toggle'), true);
  run();
  assert.equal(sent.at(-1).playing, false);
  assert.equal(w.command('rm -rf'), false, 'not a command');
  w.destroy();
  assert.equal([...doc.listeners.values()].every((s) => s.size === 0), true);
  // Put in a page that plays already (Margin updated): said at once.
  const playing = fakeDoc({ media: [element(true)] });
  const sent2: any[] = [];
  const w2 = startMedia({ doc: playing, send: (r) => sent2.push(r), setTimer, clearTimer: () => {} });
  run();
  assert.equal(sent2[0]?.playing, true);
  // Its copy's background started again (it remembers nothing): the same said again, once.
  w2.again();
  run();
  assert.equal(sent2.length, 2);
  assert.deepEqual(sent2[1], sent2[0]);
  w2.again();
  w2.again();
  run();
  assert.equal(sent2.length, 3, 'coalesced');
});

test('mini player: only media heard counts: a video playing muted on its own or a play() still without data says nothing; one heard from then on, paused or muted; its source changed, heard again', () => {
  const timers: (() => void)[] = [];
  const setTimer = (fn: () => void) => { timers.push(fn); return timers.length; };
  const run = () => { while (timers.length) timers.shift()!(); };
  const pictured = { videoWidth: 1280, videoHeight: 720, getBoundingClientRect: () => ({ width: 1280, height: 720 }) };
  // A page's own background video, playing muted as the page opens (as a preview on hover or a feed's does).
  const hero = { ...element(true), ...pictured, muted: true };
  const song = { ...element(false), localName: 'audio' };
  const doc = fakeDoc({ media: [hero, song] });
  const sent: any[] = [];
  const w = startMedia({ doc, send: (r) => sent.push(r), setTimer, clearTimer: () => {} });
  run();
  doc.fire('playing', hero); doc.fire('volumechange', hero);
  run();
  assert.equal(sent.length, 0, 'a muted video playing on its own: nothing said');
  // A play() still waiting for its first data (or one the page never got going): nothing yet.
  song.paused = false; song.readyState = 0;
  doc.fire('play', song);
  run();
  assert.equal(sent.length, 0, 'no data yet: nothing said');
  song.readyState = 4;
  doc.fire('playing', song);
  run();
  assert.equal(sent.length, 1, 'playing with sound: said');
  assert.equal(sent[0].playing, true);
  assert.equal(sent[0].video, false, 'the muted video beside it is no picture in picture');
  // Paused: said paused, though the muted video still plays.
  song.paused = true;
  doc.fire('pause', song);
  run();
  assert.equal(sent.at(-1).playing, false, 'the heard one paused: paused, whatever else plays muted');
  // The mini player's buttons: the heard one, never the muted video.
  assert.equal(w.command('toggle'), true);
  assert.equal(song.paused, false, 'the heard one played again');
  assert.equal(hero.paused, false, 'the muted video untouched');
  doc.fire('playing', song);
  run();
  assert.equal(sent.at(-1).playing, true);
  assert.equal(w.command('mute'), true);
  assert.equal(song.muted, true, 'muted: the heard one');
  assert.equal(hero.muted, true);
  doc.fire('volumechange', song);
  run();
  assert.deepEqual([sent.at(-1).playing, sent.at(-1).muted], [true, true], 'muted by the person: still counted');
  // The video unmuted as it plays: heard from then (a picture in picture's).
  hero.muted = false;
  doc.fire('volumechange', hero);
  run();
  assert.equal(sent.at(-1).video, true, 'unmuted while playing: counted, a video');
  // The song's element given another source (its player's next track): heard again before it counts.
  song.paused = true; song.muted = true;
  doc.fire('emptied', song);
  run();
  const before = sent.length;
  song.paused = false;
  doc.fire('playing', song);
  run();
  assert.equal(sent.length, before, 'its new source playing muted: nothing said for it');
  w.destroy();
  // Put in a page that plays already (Margin updated): one with sound said, one muted not.
  const quiet = fakeDoc({ media: [{ ...element(true), ...pictured, muted: true }] });
  const sent2: any[] = [];
  startMedia({ doc: quiet, send: (r) => sent2.push(r), setTimer, clearTimer: () => {} });
  run();
  assert.equal(timers.length, 0);
  assert.equal(sent2.length, 0, 'playing muted as it starts: nothing said');
});

// ---- Margin.app's side: the copy's hostMedia ----

test('mini player: hostMedia: the item\'s tab\'s page told the button; mute by the tab; its tab from the push when the copy lost the tag', async () => {
  const tabs = new Map<number, any>([[700, { id: 700, windowId: 90, url: 'https://music.example/', active: false, mutedInfo: { muted: false } }]]);
  const sent: any[] = [];
  const api: any = {
    async get(id: number) { const t = tabs.get(id); if (!t) throw new Error('no tab'); return { ...t }; },
    async query() { return [...tabs.values()]; },
    async create() { throw new Error('no'); },
    async update(id: number, props: any) { const t = tabs.get(id); if (props.muted != null) t.mutedInfo = { muted: props.muted }; return { ...t }; },
    async remove() {},
    async sendMessage(id: number, msg: any) { sent.push([id, msg]); return { ok: true }; },
  };
  const h = createHostedTabs(() => api);
  assert.deepEqual(await h.media({ itemId: 't-music', command: 'toggle' }), { ok: false }, 'no tag, no tab named: nothing');
  assert.deepEqual(await h.media({ itemId: 't-music', command: 'next', tabId: 700 }), { ok: true, tabId: 700 });
  assert.deepEqual(sent, [[700, { type: 'mediaCommand', command: 'next' }]]);
  assert.equal(h.itemOf(700), 't-music', 'tagged now');
  assert.deepEqual(await h.media({ itemId: 't-music', command: 'mute' }), { ok: true, muted: true, tabId: 700 });
  assert.equal(sent.length, 1, 'mute: the tab, not the page');
  await assert.rejects(h.media({ itemId: 't-music', command: 'eval' }), /not a media command/);
  await assert.rejects(h.media({ itemId: '../x y', command: 'toggle' }), /no item/);
  assert.deepEqual(await h.media({ itemId: 't-other', command: 'toggle', tabId: 700 }), { ok: false }, 'another item\'s tab: never');
});

test('mini player: hostMedia after the copy started again: an old tab id at another address is never used; the tab at the item\'s address is', async () => {
  // (Safari gives every tab a new id as the copy's background starts again: id 3 was the music, is a mail page now.)
  const tabs = new Map<number, any>([
    [3, { id: 3, windowId: 90, url: 'https://mail.example/', mutedInfo: { muted: false } }],
    [41, { id: 41, windowId: 90, url: 'https://music.example/#now', audible: true, mutedInfo: { muted: false } }],
  ]);
  const sent: any[] = [];
  const api: any = {
    async get(id: number) { const t = tabs.get(id); if (!t) throw new Error('no tab'); return { ...t }; },
    async query() { return [...tabs.values()]; },
    async create() { throw new Error('no'); },
    async update(id: number, props: any) { const t = tabs.get(id); if (props.muted != null) t.mutedInfo = { muted: props.muted }; return { ...t }; },
    async remove() {},
    async sendMessage(id: number, msg: any) { sent.push([id, msg]); return { ok: true }; },
  };
  const h = createHostedTabs(() => api);
  assert.deepEqual(await h.media({ itemId: 't-music', command: 'toggle', tabId: 3, url: 'https://music.example/' }), { ok: true, tabId: 41 });
  assert.deepEqual(sent, [[41, { type: 'mediaCommand', command: 'toggle' }]], 'never the mail page');
  assert.equal(h.itemOf(41), 't-music');
  // Two untagged tabs at its address, neither playing: none, never a guess.
  tabs.set(42, { id: 42, windowId: 90, url: 'https://video.example/' });
  tabs.set(43, { id: 43, windowId: 91, url: 'https://video.example/' });
  assert.deepEqual(await h.media({ itemId: 't-video', command: 'toggle', url: 'https://video.example/' }), { ok: false });
});

test('mini player: the UI\'s buttons: each a valid action the runtime sends', () => {
  const s = M.defaultState();
  const ctx = contextFromState(s);
  for (const name of ['media.toggle', 'media.prev', 'media.next', 'media.mute', 'media.focus']) {
    assert.equal(checkAction(name, undefined, ctx).ok, true, name);
    assert.equal(requestFor(name, undefined, { state: s, ui: { windowId: 1 } }).kind, 'send', name);
  }
  // (The registry alone, for the extension's own UI: the background source picked.)
  const reg = createMediaRegistry({ now: () => 5000 });
  reg.report({ id: 9, windowId: 1 }, { playing: true, title: 'X' });
  assert.equal(reg.current(9), null, 'in front: not it');
  assert.equal(reg.current(1)?.tabId, 9);
});
