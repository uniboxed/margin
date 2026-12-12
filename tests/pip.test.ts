// Picture in picture (docs/PICTURE-IN-PICTURE.md): its geometry and spring (app/shared/ui/pip-motion.ts), a page's
// source on stand-in WebCodecs (extension/content/pip.ts), the copy's `hostPip` and the frames it passes on
// (background/hosted.ts, handlers.ts), the media report's `video`. The window's element is drawn in both engines by
// tests/theme/pip.test.ts; when it starts and ends is margin-core's (session/pip_tests.rs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PIP, clampWidth, createVelocity, defaultWidth, glide, inside, pinchAnchor, pinched, placeArea, placeFrom, placeOf, restAfterDrag, restAt, restFor,
  restPoint, screenOf, screensFrom, sizeAt, sizeClass, springAt, widthBounds,
} from '../app/shared/ui/pip-motion.ts';
import { PIP_CODEC, createPipSource, encodeSize, pickVideo, playsVideo } from '../extension/content/pip.ts';
import { createHostedTabs, pipFlow } from '../extension/background/hosted.ts';
import { createMediaRegistry } from '../extension/background/media.ts';
import { hoverMarks } from '../app/shared/ui/hover-marks.ts';

const AREA = { left: 260, top: 8, width: 1244, height: 933 };

test('pip: its size: a default share of the page area within bounds, a pinch kept between its least and largest width', () => {
  assert.equal(defaultWidth(AREA, 16 / 9), Math.round(Math.min(PIP.defaultMax, Math.max(PIP.defaultMin, AREA.width * PIP.defaultShare))));
  const { min, max } = widthBounds(AREA, 16 / 9);
  assert.equal(min, PIP.minWidth);
  assert.equal(max, Math.min(AREA.width * PIP.maxShare, AREA.height * PIP.maxShare * 16 / 9));
  assert.equal(clampWidth(AREA, 16 / 9, 10), min);
  assert.equal(clampWidth(AREA, 16 / 9, 99999), Math.round(max));
  // A tall video: its largest width from the page area's height.
  assert.ok(widthBounds(AREA, 9 / 16).max <= AREA.height * PIP.maxShare * 9 / 16 + 1e-9 || widthBounds(AREA, 9 / 16).max === PIP.minWidth);
  assert.deepEqual(sizeAt(400, 16 / 9), { width: 400, height: 225 });
  // A pinch about the fingers: the point under them stays.
  const start = { left: 1000, top: 600, width: 400, height: 225 };
  const anchor = { x: 1100, y: 650 };
  const b = pinched(AREA, 16 / 9, start, anchor, 1.5);
  assert.equal(b.width, 600);
  assert.ok(Math.abs((anchor.x - b.left) / b.width - 0.25) < 1e-9 && Math.abs((anchor.y - b.top) / b.height - (50 / 225)) < 0.01);
  assert.equal(pinched(AREA, 16 / 9, start, anchor, 0.01).width, PIP.minWidth, 'never below its least');
  assert.equal(pinched(AREA, 16 / 9, start, anchor, 50).width, clampWidth(AREA, 16 / 9, 1e9), 'never above its largest');
});

test('pip: its display: the visible frame its middle is in, else the nearest; its size class by its width (Arc\'s four)', () => {
  const main = { left: 0, top: 25, width: 1512, height: 870 }, second = { left: 1512, top: 0, width: 1920, height: 1050 };
  assert.equal(screenOf([main, second], { left: 1350, top: 500, width: 400, height: 225 }), second, 'its middle past the edge: the second');
  assert.equal(screenOf([main, second], { left: 1000, top: 500, width: 400, height: 225 }), main);
  assert.equal(screenOf([main, second], { left: -900, top: 500, width: 400, height: 225 }), main, 'off every display: the nearest');
  assert.equal(screenOf([], { left: 0, top: 0, width: 1, height: 1 }), null);
  assert.deepEqual([200, 259, 260, 379, 380, 639, 640, 1200].map(sizeClass), ['tiny', 'tiny', 'small', 'small', 'normal', 'normal', 'large', 'large']);
  // The displays as the app says them: only sound ones.
  assert.deepEqual(screensFrom([[0, 25, 1512, 870], [1512, 0, 'x', 1050], { x: 1512, y: 0, width: 1920, height: 1050 }, [0, 0, 50, 50]]), [main, second]);
  assert.deepEqual(screensFrom('no'), []);
});

test('pip: at rest in a corner of the page area, inset; tucked at an edge with a strip showing', () => {
  const s = { width: 400, height: 225 };
  assert.deepEqual(restPoint(AREA, s, { corner: 'tl', tucked: null }), { x: AREA.left + PIP.inset, y: AREA.top + PIP.inset });
  assert.deepEqual(restPoint(AREA, s, { corner: 'br', tucked: null }), { x: AREA.left + AREA.width - PIP.inset - 400, y: AREA.top + AREA.height - PIP.inset - 225 });
  assert.deepEqual(restPoint(AREA, s, { corner: 'bl', tucked: 'left' }).x, AREA.left - 400 + PIP.tuckedStrip);
  assert.deepEqual(restPoint(AREA, s, { corner: 'tr', tucked: 'right' }).x, AREA.left + AREA.width - PIP.tuckedStrip);
});

test('pip: a throw rests at the corner nearest where it would coast to; far enough past a side edge, tucked there', () => {
  const s = { width: 400, height: 225 };
  const mid = { x: AREA.left + AREA.width / 2 - 200, y: AREA.top + AREA.height / 2 - 112 };
  // Let go in the middle, still: the nearer quarter decides; thrown, its way does.
  assert.deepEqual(restFor(AREA, s, { x: mid.x + 10, y: mid.y + 10 }, { x: 0, y: 0 }), { corner: 'br', tucked: null });
  assert.deepEqual(restFor(AREA, s, { x: mid.x + 10, y: mid.y + 10 }, { x: -1500, y: -1000 }), { corner: 'tl', tucked: null });
  assert.deepEqual(restFor(AREA, s, { x: mid.x - 10, y: mid.y + 10 }, { x: 2000, y: -1500 }), { corner: 'tr', tucked: null });
  // Let go mostly past the left edge: tucked; a fast throw that way from inside too; a small overhang isn't.
  assert.deepEqual(restFor(AREA, s, { x: AREA.left - 200, y: AREA.top + 700 }, { x: 0, y: 0 }), { corner: 'bl', tucked: 'left' });
  assert.deepEqual(restFor(AREA, s, { x: AREA.left + 40, y: AREA.top + 20 }, { x: -2500, y: 0 }), { corner: 'tl', tucked: 'left' });
  assert.deepEqual(restFor(AREA, s, { x: AREA.left - 50, y: AREA.top + 20 }, { x: 0, y: 0 }), { corner: 'tl', tucked: null });
  assert.deepEqual(restFor(AREA, s, { x: AREA.left + AREA.width - 150, y: AREA.top + 20 }, { x: 0, y: 0 }), { corner: 'tr', tucked: 'right' });
});

test('pip: left anywhere it stays there, kept inside its display; past a side edge, tucked; a throw still goes to a corner', () => {
  const s = { width: 400, height: 225 };
  // Left in the middle: there (Tirth: "move it to anyplace i want"), as an offset from the display's top left.
  const mid = { x: AREA.left + 500, y: AREA.top + 300 };
  assert.deepEqual(restAt(AREA, s, mid), { corner: 'tr', tucked: null, at: { x: 500, y: 300 } }, 'its corner: the quarter its middle is in');
  assert.deepEqual(restPoint(AREA, s, restAt(AREA, s, mid)), mid, 'rests exactly where it was left');
  // Partly past the bottom or a side (less than the tuck's share): kept inside the visible frame, flush with it.
  assert.deepEqual(restPoint(AREA, s, restAt(AREA, s, { x: AREA.left + 700, y: AREA.top + AREA.height - 100 })), { x: AREA.left + 700, y: AREA.top + AREA.height - 225 });
  assert.deepEqual(restPoint(AREA, s, restAt(AREA, s, { x: AREA.left + AREA.width - 350, y: AREA.top + 50 })), { x: AREA.left + AREA.width - 400, y: AREA.top + 50 }, 'an eighth past the right edge: flush with it');
  assert.deepEqual(restPoint(AREA, s, restAt(AREA, s, { x: AREA.left - 60, y: AREA.top - 40 })), { x: AREA.left, y: AREA.top });
  // More than a quarter of it past the left or right edge: tucked there.
  assert.deepEqual(restAt(AREA, s, { x: AREA.left - 150, y: AREA.top + 700 }), { corner: 'bl', tucked: 'left' });
  assert.deepEqual(restAt(AREA, s, { x: AREA.left + AREA.width - 250, y: AREA.top + 20 }), { corner: 'tr', tucked: 'right' });
  // A drag let go slowly stays; let go at a throw's speed goes to the corner it's thrown to (Arc's measured throw).
  assert.deepEqual(restAfterDrag(AREA, s, mid, { x: -300, y: -200 }).at, { x: 500, y: 300 });
  assert.deepEqual(restAfterDrag(AREA, s, mid, { x: -1500, y: -1000 }), { corner: 'tl', tucked: null });
  assert.ok(Math.hypot(300, 200) < PIP.throwSpeed && Math.hypot(1500, 1000) > PIP.throwSpeed);
  // Larger than the frame (a display made smaller): its top left edges in.
  assert.deepEqual(inside({ left: 0, top: 0, width: 300, height: 200 }, s, { x: 50, y: 50 }), { x: 0, y: 0 });
});

test('pip: a pinch grows it out of its corner when it rests in one, about the fingers when it was left somewhere', () => {
  const b = { left: 800, top: 600, width: 400, height: 225 };
  assert.deepEqual(pinchAnchor(b, { corner: 'br', tucked: null }, { x: 900, y: 700 }), { x: 1200, y: 825 }, 'its bottom right corner');
  assert.deepEqual(pinchAnchor(b, { corner: 'tl', tucked: null }, { x: 900, y: 700 }), { x: 800, y: 600 });
  assert.deepEqual(pinchAnchor(b, { corner: 'tl', tucked: null, at: { x: 1, y: 2 } }, { x: 900, y: 700 }), { x: 900, y: 700 }, 'left somewhere: the fingers');
  assert.deepEqual(pinchAnchor(b, { corner: 'tl', tucked: null, at: { x: 1, y: 2 } }, null), { x: 1000, y: 712.5 }, 'no fingers said: its middle');
  // Grown out of the bottom right corner: that corner stays put.
  const g = pinched(AREA, 16 / 9, b, pinchAnchor(b, { corner: 'br', tucked: null }), 1.5);
  assert.deepEqual([g.left + g.width, g.top + g.height], [1200, 825]);
});

test('pip: its place kept for the next one: the display, a corner or where it was left (never tucked), the person\'s width', () => {
  const second = { left: 1512, top: 0, width: 1920, height: 1050 };
  const kept = placeOf(second, { corner: 'tr', tucked: null, at: { x: 300, y: 40 } }, 520);
  assert.deepEqual(kept, { area: second, corner: 'tr', at: { x: 300, y: 40 }, width: 520 });
  assert.deepEqual(placeOf(second, { corner: 'br', tucked: 'right' }, null), { area: second, corner: 'br', at: null, width: null }, 'tucked: its corner');
  // Read back as the app keeps it (JSON), anything unsound: none.
  assert.deepEqual(placeFrom(JSON.parse(JSON.stringify(kept))), kept);
  assert.equal(placeFrom({ area: second, corner: 'middle' }), null);
  assert.equal(placeFrom(null), null);
  assert.deepEqual(placeFrom({ area: [1512, 0, 1920, 1050], corner: 'bl', at: { x: 'a' }, width: -3 }), { area: second, corner: 'bl', at: null, width: null });
  // It opens on that display while it's there; else on the first (Margin's window's).
  assert.equal(placeArea([AREA, second], kept), second);
  assert.equal(placeArea([AREA], kept), AREA);
  assert.equal(placeArea([AREA, second], null), AREA);
  assert.equal(placeArea([], kept), null);
});

test('pip: the spring: ends where it\'s sent, overshoots a little under 1, never with 1; a glide ends exactly at its box', () => {
  const at = (t: number, d: number) => springAt(0, 100, 0, t, 0.4, d).value;
  assert.ok(Math.abs(at(3, 0.78) - 100) < 0.01 && Math.abs(at(3, 1) - 100) < 0.01 && Math.abs(at(3, 1.4) - 100) < 0.01);
  let peak = 0, peakCrit = 0;
  for (let t = 0; t < 2; t += 0.004) { peak = Math.max(peak, at(t, PIP.damping)); peakCrit = Math.max(peakCrit, at(t, 1)); }
  assert.ok(peak > 100 && peak < 106, `a small overshoot: ${peak}`);
  assert.ok(peakCrit <= 100 + 1e-6, 'none critically damped');
  // A throw's velocity carries it on first.
  assert.ok(springAt(0, 100, 2000, 0.03, 0.4, 0.78).value > springAt(0, 100, 0, 0.03, 0.4, 0.78).value);
  const g = glide({ left: 0, top: 0, width: 300, height: 169 }, { left: 900, top: 600, width: 400, height: 225 }, { x: 0, y: 0 });
  let t = 0, last;
  while (!(last = g.at(t)).done && t < 5) t += 1 / 60;
  assert.ok(t < 2, `settled in ${t.toFixed(2)} s`);
  assert.deepEqual(last.box, { left: 900, top: 600, width: 400, height: 225 });
});

test('pip: a throw\'s velocity from the pointer\'s last 100 ms; still when it stopped moving', () => {
  const v = createVelocity(100);
  v.add(0, 0, 0); v.add(50, 50, 10); v.add(100, 100, 20);
  assert.deepEqual(v.get(100), { x: 1000, y: 200 });
  assert.deepEqual(v.get(400), { x: 0, y: 0 }, 'held before the release: no throw');
});

// ---- the page's source, on stand-in WebCodecs ----

function fakeVideo(over: Partial<Record<string, any>> = {}) {
  return {
    localName: 'video', videoWidth: 1280, videoHeight: 720, paused: false, ended: false, readyState: 4, muted: false, volume: 1,
    currentTime: 1, duration: 120, isConnected: true,
    getBoundingClientRect: () => ({ width: 640, height: 360 }),
    play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; },
    ...over,
  };
}

function fakeWorld({ videos = [fakeVideo()], taint = false, answer = (_type: string): unknown => undefined } = {}) {
  const encoded: any[] = [];
  const configs: any[] = [];
  let closed = 0;
  class VideoFrame {
    src: any; opts: any;
    constructor(src: any, opts: any) { if (taint && src?.localName === 'video') { const e = new Error('tainted'); e.name = 'SecurityError'; throw e; } this.src = src; this.opts = opts; }
    close() {}
  }
  class VideoEncoder {
    state = 'unconfigured';
    encodeQueueSize = 0;
    init: any;
    constructor(init: any) { this.init = init; }
    configure(c: any) { configs.push(c); this.state = 'configured'; }
    encode(frame: any, opts: any) {
      encoded.push(opts);
      const bytes = new Uint8Array([0, 0, 0, 1, opts.keyFrame ? 0x65 : 0x41]);
      this.init.output({ type: opts.keyFrame ? 'key' : 'delta', timestamp: frame.opts.timestamp, byteLength: bytes.length, copyTo: (d: Uint8Array) => d.set(bytes) });
    }
    close() { this.state = 'closed'; closed++; }
  }
  class OffscreenCanvas { width: number; height: number; constructor(width: number, height: number) { this.width = width; this.height = height; } getContext() { return { drawImage() {} }; } }
  const listeners = new Map<string, Set<any>>();
  const timers: (() => void)[] = [];
  const doc: any = {
    title: ' A film ',
    visibilityState: 'hidden',
    defaultView: { VideoEncoder, VideoFrame, OffscreenCanvas },
    querySelectorAll: (sel: string) => (sel === 'video' ? videos : []),
    addEventListener: (t: string, f: any) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(f); },
    removeEventListener: (t: string, f: any) => listeners.get(t)?.delete(f),
    fire: (t: string, target: any) => { for (const f of listeners.get(t) ?? []) f({ type: t, target }); },
    listeners,
  };
  const sent: [string, any][] = [];
  let clock = 0;
  const src = createPipSource({
    doc, send: (type, payload) => { sent.push([type, payload]); return answer(type); }, now: () => clock,
    setTimer: (fn) => { timers.push(fn); return timers.length; }, clearTimer: () => {},
  });
  return { doc, src, sent, encoded, configs, get closed() { return closed; }, timers, advance(ms: number) { clock += ms; }, runTimers() { const t = timers.splice(0); t.forEach((f) => f()); } };
}

test('pip: the page\'s video: the largest playing one with a picture; worth one from 160×90 on the page', () => {
  const small = fakeVideo({ getBoundingClientRect: () => ({ width: 300, height: 170 }) });
  const big = fakeVideo({ getBoundingClientRect: () => ({ width: 900, height: 500 }) });
  const paused = fakeVideo({ paused: true, getBoundingClientRect: () => ({ width: 2000, height: 1000 }) });
  const noPicture = fakeVideo({ videoWidth: 0, videoHeight: 0, getBoundingClientRect: () => ({ width: 3000, height: 2000 }) });
  const doc: any = { querySelectorAll: () => [small, paused, big, noPicture] };
  assert.equal(pickVideo(doc), big);
  assert.equal(playsVideo(doc), true);
  assert.equal(pickVideo({ querySelectorAll: () => [paused] } as any), paused, 'none playing: the largest with a picture');
  assert.equal(playsVideo({ querySelectorAll: () => [paused] } as any), false);
  assert.equal(playsVideo({ querySelectorAll: () => [fakeVideo({ getBoundingClientRect: () => ({ width: 120, height: 80 }) })] } as any), false, 'a thumbnail');
  // A muted one larger than the one with sound (an ad's, a preview's): the one with sound.
  const film = fakeVideo({ getBoundingClientRect: () => ({ width: 640, height: 360 }) });
  const mutedAd = fakeVideo({ muted: true, getBoundingClientRect: () => ({ width: 1280, height: 720 }) });
  const silent = fakeVideo({ volume: 0, getBoundingClientRect: () => ({ width: 1280, height: 720 }) });
  assert.equal(pickVideo({ querySelectorAll: () => [mutedAd, film, silent] } as any), film, 'the one playing with sound');
  assert.equal(pickVideo({ querySelectorAll: () => [mutedAd] } as any), mutedAd, 'none with sound: the largest playing');
});

test('pip: the frames\' size: about its pixels on screen, the video\'s shape, even, never more than the video', () => {
  assert.deepEqual(encodeSize({ videoWidth: 1920, videoHeight: 1080 }, { width: 884 }), { width: 884, height: 498 });
  assert.deepEqual(encodeSize({ videoWidth: 640, videoHeight: 360 }, { width: 1200 }), { width: 640, height: 360 });
  assert.deepEqual(encodeSize({ videoWidth: 4096, videoHeight: 2160 }, { width: 9999 }), { width: 1920, height: 1012 });
  assert.deepEqual(encodeSize({ videoWidth: 1080, videoHeight: 1920 }, { width: 1080 }), { width: 1080, height: 1920 });
});

test('pip: started, its frames encoded and sent (a key frame first, then every 2 s), its state said; stopped, nothing more', () => {
  const w = fakeWorld();
  assert.equal(w.src.start({ width: 960 }), true);
  assert.equal(w.configs.length, 1);
  assert.equal(w.configs[0].codec, PIP_CODEC);
  assert.deepEqual([w.configs[0].width, w.configs[0].height], [960, 540]);
  assert.equal(w.configs[0].latencyMode, 'realtime');
  const chunks = w.sent.filter(([t]) => t === 'pipChunk').map(([, c]) => c);
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].key, true);
  assert.equal(chunks[0].seq, 1);
  assert.equal(chunks[0].data, Buffer.from([0, 0, 0, 1, 0x65]).toString('base64'));
  const state = w.sent.find(([t]) => t === 'pipState')?.[1];
  assert.deepEqual({ ...state }, { playing: true, ended: false, muted: false, rate: 1, time: 1, duration: 120, aspect: 1280 / 720, unavailable: null, title: 'A film' });
  // Hidden: a timer at the frame rate reads the next frame, only once the video moved on.
  w.runTimers();
  assert.equal(w.sent.filter(([t]) => t === 'pipChunk').length, 1, 'the same picture: not sent again');
  (w.doc.querySelectorAll('video')[0] as any).currentTime = 1.04;
  w.advance(40);
  w.runTimers();
  const later = w.sent.filter(([t]) => t === 'pipChunk').map(([, c]) => c);
  assert.equal(later.length, 2);
  assert.equal(later[1].key, false);
  (w.doc.querySelectorAll('video')[0] as any).currentTime = 3.1;
  w.advance(2100);
  w.runTimers();
  assert.equal(w.sent.filter(([t]) => t === 'pipChunk').at(-1)?.[1].key, true, 'a key frame every 2 s');
  w.src.stop();
  assert.equal(w.closed, 1);
  const n = w.sent.length;
  w.runTimers();
  w.doc.fire('play', w.doc.querySelectorAll('video')[0]);
  assert.equal(w.sent.length, n, 'stopped: nothing');
  assert.equal(w.doc.listeners.get('play')?.size ?? 0, 0);
});

test('pip: no frame read while the last one is still on its way to the copy\'s background; read again once it\'s taken', async () => {
  // (Frames never pile up in the background tab switches go through: one skipped is never encoded, so the decoder
  // loses none it needs.)
  let release: (() => void) | null = null;
  const w = fakeWorld({ answer: (type) => (type === 'pipChunk' ? new Promise<void>((r) => { release = r; }) : undefined) });
  assert.equal(w.src.start({ width: 960 }), true);
  const chunks = () => w.sent.filter(([t]) => t === 'pipChunk').length;
  assert.equal(chunks(), 1, 'the first frame sent');
  const v = w.doc.querySelectorAll('video')[0] as any;
  for (const t of [1.04, 1.08, 1.12]) {
    v.currentTime = t;
    w.advance(40);
    w.runTimers();
  }
  assert.equal(chunks(), 1, 'still on its way: no frame read');
  release!();
  await Promise.resolve();
  await Promise.resolve();
  v.currentTime = 1.16;
  w.advance(40);
  w.runTimers();
  assert.equal(chunks(), 2, 'taken: the next frame read and sent');
  w.src.stop();
});

test('pip: a video it may not read (another site\'s, protected): said once, no frames, its buttons still work', () => {
  const w = fakeWorld({ taint: true });
  assert.equal(w.src.start({ width: 640 }), true);
  assert.equal(w.sent.filter(([t]) => t === 'pipChunk').length, 0);
  const states = w.sent.filter(([t]) => t === 'pipState').map(([, s]) => s);
  assert.equal(states.at(-1).unavailable, 'protected');
  const v = w.doc.querySelectorAll('video')[0];
  assert.equal(w.src.command('toggle'), true);
  assert.equal(v.paused, true);
  assert.equal(w.src.command('skip', 10), true);
  assert.equal(v.currentTime, 11);
  assert.equal(w.src.command('seek', 500), true);
  assert.equal(v.currentTime, 120, 'never past its end');
  assert.equal(w.src.command('seek'), false, 'a seek with no time');
  assert.equal(w.src.command('eval'), false);
  assert.equal(w.src.command('rate', 1.5), true);
  assert.equal(w.src.command('rate', 25), false);
  assert.equal(v.playbackRate, 1.5);
  assert.equal(w.src.command('mute'), true);
  assert.equal(v.muted, true);
});

test('pip: no video in the page: not started', () => {
  const w = fakeWorld({ videos: [] });
  assert.equal(w.src.start({}), false);
  assert.equal(w.sent.length, 0);
});

// ---- the copy: Margin.app's hostPip, the frames passed on ----

test('pip: hostPip: the item\'s tab\'s page told; only that tab is the one its frames come from; refused otherwise', async () => {
  const tabs = new Map<number, any>([[700, { id: 700, windowId: 90, url: 'https://video.example/', active: false }]]);
  const sent: any[] = [];
  let answer: any = { ok: true };
  const api: any = {
    async get(id: number) { const t = tabs.get(id); if (!t) throw new Error('no tab'); return { ...t }; },
    async query() { return [...tabs.values()]; },
    async create() { throw new Error('no'); },
    async update(id: number) { return { ...tabs.get(id) }; },
    async remove() {},
    async sendMessage(id: number, msg: any) { sent.push([id, msg]); return answer; },
  };
  const h = createHostedTabs(() => api);
  assert.deepEqual(await h.pip({ itemId: 't-v', command: 'start' }), { ok: false, why: 'no tab' });
  assert.deepEqual(await h.pip({ itemId: 't-v', command: 'start', tabId: 700, fps: 30 }), { ok: true, tabId: 700 });
  assert.deepEqual(sent.at(-1), [700, { type: 'pip', command: 'start', arg: undefined, width: undefined, height: undefined, fps: 30, itemId: 't-v' }]);
  assert.equal(h.pipOf(700), 't-v');
  assert.equal(h.pipOf(701), null);
  assert.deepEqual(await h.pip({ itemId: 't-v', command: 'size', arg: { width: 880, height: 'x' } }), { ok: true, tabId: 700 });
  assert.deepEqual(sent.at(-1)[1].arg, { width: 880, height: undefined });
  assert.deepEqual(await h.pip({ itemId: 't-v', command: 'stop' }), { ok: true, tabId: 700 });
  assert.equal(h.pipOf(700), null, 'stopped: its frames no longer passed on');
  answer = { ok: false, why: 'no video' };
  assert.deepEqual(await h.pip({ itemId: 't-v', command: 'start' }), { ok: false, why: 'no video' });
  assert.equal(h.pipOf(700), null, 'not started: none');
  await assert.rejects(h.pip({ itemId: 't-v', command: 'eval' }), /not a picture in picture command/);
  await assert.rejects(h.pip({ itemId: 'peek-card', command: 'start' }), /no item/);
});

test('pip: hostPip after the copy started again: a tab from before taken only at the item\'s address, else found by it, never a guess', async () => {
  // (Safari gives every tab a new id when a copy's background starts again, and an id from before may be another tab's
  // now: 2026-12-05, "its page didn't start it (no tab)" and "(its page didn't)" after Margin came back.)
  const tabs = new Map<number, any>([
    [700, { id: 700, windowId: 90, url: 'https://other.example/', audible: false }],
    [9001, { id: 9001, windowId: 95, url: 'https://video.example/watch?v=1#t=3', audible: true }],
  ]);
  const sent: any[] = [];
  const api: any = {
    async get(id: number) { const t = tabs.get(id); if (!t) throw new Error('no tab'); return { ...t }; },
    async query() { return [...tabs.values()].map((t) => ({ ...t })); },
    async create() { throw new Error('no'); },
    async update(id: number) { return { ...tabs.get(id) }; },
    async remove() {},
    async sendMessage(id: number, msg: any) { sent.push([id, msg]); return { ok: true }; },
  };
  const url = 'https://video.example/watch?v=1';
  const h = createHostedTabs(() => api);
  assert.deepEqual(await h.pip({ itemId: 't-v', command: 'start', tabId: 700, url }), { ok: true, tabId: 9001 }, 'not at its address: found by it');
  assert.equal(sent.at(-1)[0], 9001);
  assert.equal(h.pipOf(9001), 't-v');
  assert.equal(h.itemOf(9001), 't-v', 'tagged again');
  // Two untagged tabs at its address: the audible one; two audible: none.
  const h2 = createHostedTabs(() => api);
  tabs.set(9002, { id: 9002, windowId: 96, url, audible: false });
  assert.deepEqual(await h2.pip({ itemId: 't-v', command: 'start', url }), { ok: true, tabId: 9001 });
  tabs.set(9002, { id: 9002, windowId: 96, url, audible: true });
  const h3 = createHostedTabs(() => api);
  assert.deepEqual(await h3.pip({ itemId: 't-v', command: 'stop', url }), { ok: false, why: 'no tab' }, 'never a guess');
  // Without an address (an older app): the tab named, as before.
  const h4 = createHostedTabs(() => api);
  assert.deepEqual(await h4.pip({ itemId: 't-v', command: 'start', tabId: 700 }), { ok: true, tabId: 700 });
});

test('pip: hostPip to a page its messages no longer reach (its script began before the copy\'s background): run in its world', async () => {
  // (2026-12-05: after a restart, "tab 187's page didn't answer its start: null"; WebKit keeps a page's listener with
  // the background before, while the scripts the copy runs reach its world.)
  const api: any = {
    async get(id: number) { return { id, windowId: 95, url: 'https://video.example/' }; },
    async query() { return []; },
    async create() { throw new Error('no'); },
    async update(id: number) { return { id }; },
    async remove() {},
    async sendMessage() { return undefined; },
  };
  const ran: any[] = [];
  const h = createHostedTabs(() => api, undefined, undefined, undefined, async (tabId, m) => { ran.push([tabId, m.command]); return { ok: true }; });
  assert.deepEqual(await h.pip({ itemId: 't-v', command: 'start', tabId: 9001 }), { ok: true, tabId: 9001 });
  assert.deepEqual(ran, [[9001, 'start']]);
  assert.equal(h.pipOf(9001), 't-v');
  // A page that answers by message: nothing run; one that answers why not: that answer.
  api.sendMessage = async () => ({ ok: false, why: 'no video' });
  assert.deepEqual(await h.pip({ itemId: 't-v', command: 'toggle' }), { ok: false, why: 'no video' });
  assert.equal(ran.length, 1);
  // Neither reached: its page didn't.
  api.sendMessage = async () => undefined;
  const h2 = createHostedTabs(() => api);
  assert.deepEqual(await h2.pip({ itemId: 't-v', command: 'start', tabId: 9001 }), { ok: false, why: 'its page didn\'t' });
});

test('pip: a page still running after the copy started again: its frames taken for the item it names; another page told to stop', async () => {
  const told: any[] = [];
  const api: any = {
    async get(id: number) { return { id, windowId: 95, url: 'https://video.example/' }; },
    async query() { return []; },
    async create() { throw new Error('no'); },
    async update(id: number) { return { id }; },
    async remove() {},
    async sendMessage(id: number, msg: any) { told.push([id, msg]); return { ok: true }; },
  };
  const h = createHostedTabs(() => api);
  assert.equal(h.pipOf(9001), null, 'this copy remembers nothing');
  assert.equal(h.pipAgain(9001, 'bad item id!'), null);
  assert.equal(h.pipAgain(9001, 't-v'), 't-v', 'its page names its item: taken again');
  assert.equal(h.pipOf(9001), 't-v');
  assert.equal(h.itemOf(9001), 't-v');
  assert.equal(h.pipAgain(9002, 't-x'), null, 'one runs at a time');
  assert.deepEqual(told, [[9002, { type: 'pip', command: 'stop' }]]);
  h.pipAgain(9002, 't-x');
  assert.equal(told.length, 1, 'told once');
  // A tab that's another item's, or an item whose tab is another: never taken.
  const h2 = createHostedTabs(() => api);
  await h2.adopt({ tabId: 9003, itemId: 't-w' });
  assert.equal(h2.pipAgain(9003, 't-v'), null);
  assert.equal(h2.pipAgain(9004, 't-w'), null);
});

test('pip: each frame says how it came (its read, its wait, its tab hidden) and the item it was started for; its state too', async () => {
  let release: (() => void) | null = null;
  const w = fakeWorld({ answer: (type) => (type === 'pipChunk' ? new Promise<void>((r) => { release = r; }) : undefined) });
  assert.equal(w.src.start({ width: 960, itemId: 't-v' }), true);
  const first = w.sent.find(([t]) => t === 'pipChunk')?.[1];
  assert.equal(first.itemId, 't-v');
  assert.deepEqual(Object.keys(first.flow).sort(), ['at', 'by', 'gap', 'hidden', 'waited']);
  assert.equal(first.flow.by, 'ask');
  assert.equal(first.flow.gap, 0);
  assert.equal(w.sent.find(([t]) => t === 'pipState')?.[1].itemId, 't-v');
  w.advance(30);
  release!();
  await Promise.resolve();
  await Promise.resolve();
  (w.doc.querySelectorAll('video')[0] as any).currentTime = 1.04;
  w.advance(10);
  w.runTimers();
  const next = w.sent.filter(([t]) => t === 'pipChunk').at(-1)?.[1];
  assert.equal(next.flow.by, 'timer');
  assert.equal(next.flow.gap, 40, 'read 40 ms after the one before');
  assert.equal(next.flow.waited, 30, 'the one before waited 30 ms for the copy');
  w.src.stop();
});

test('pip: a frame\'s flow passed on checked, with the time its copy took it', () => {
  assert.deepEqual(pipFlow({ at: 1000.4, gap: 33, by: 'video', hidden: true, waited: 2, extra: 'x' }, 1040), { at: 1000, gap: 33, by: 'video', hidden: true, waited: 2, copyAt: 1040 });
  assert.equal(pipFlow({ at: 'x', gap: 1, waited: 1 }, 5), null);
  assert.equal(pipFlow(null, 5), null);
  assert.equal(pipFlow({ at: 1, gap: 1, waited: 1, by: '<b>' }, 5)?.by, 'ask');
});

test('pip: a page\'s media report says a video plays only while it plays', () => {
  const reg = createMediaRegistry({ now: () => 1000 });
  assert.equal(reg.report({ id: 9, windowId: 1 }, { playing: true, video: true, title: 'V' })?.video, true);
  assert.equal(reg.report({ id: 9, windowId: 1 }, { playing: false, video: true, title: 'V' })?.video, false);
  assert.equal(reg.audible({ id: 10, windowId: 1, audible: true, title: 'S' })?.video, false, 'Safari\'s audible alone: no video');
});

test('a never-key panel\'s hover marks (ui/hover-marks.ts): the element under the pointer and its ancestors, moved as it moves, cleared as it leaves', () => {
  type El = { name: string, parentElement: El | null, attrs: Set<string>, setAttribute(n: string, v: string): void, removeAttribute(n: string): void, hasAttribute(n: string): boolean };
  const el = (name: string, parentElement: El | null): El => ({
    name, parentElement, attrs: new Set(),
    setAttribute(n) { this.attrs.add(n); }, removeAttribute(n) { this.attrs.delete(n); }, hasAttribute(n) { return this.attrs.has(n); },
  });
  const root = el('root', null);
  const bar = el('bar', root);
  const a = el('a', bar);
  const b = el('b', root);
  const at: Record<string, El> = { '1,1': a, '2,2': b };
  const doc = { elementFromPoint: (x: number, y: number) => at[`${x},${y}`] ?? null } as unknown as Document;
  const hover = hoverMarks(doc);
  const marked = () => [root, bar, a, b].filter((e) => e.attrs.has('m-hover')).map((e) => e.name);
  hover.at(1, 1);
  assert.deepEqual(marked(), ['root', 'bar', 'a']);
  hover.at(2, 2);
  assert.deepEqual(marked(), ['root', 'b']);
  hover.at(Number.NaN, 2);
  assert.deepEqual(marked(), []);
  hover.at(2, 2);
  hover.at(null, null);
  assert.deepEqual(marked(), []);
});
