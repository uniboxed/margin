// Picture in picture's source in a page (docs/PICTURE-IN-PICTURE.md): the playing video's frames, made small and
// encoded as H.264 here (WebCodecs: the page's own hardware encoder), sent to the copy's background as they come out
// (the page request `pipChunk`), which passes them to Margin.app, whose window draws them (app/shared/ui/pip.ts). What
// the video does (playing, its time, its length, its shape, ended) goes the same way (`pipState`), when it changes and
// once a second while it plays (the scrubber's time). The person's buttons come back as `pip` messages (`command`).
//
// - Started and stopped only by the background (Margin.app's `hostPip`); nothing runs before, nothing after.
// - The video: the one playing with sound with the largest box, else the largest playing, else the largest with a
//   picture (a page's own player keeps one <video>; an ad's is smaller, or muted). Gone from the page (a player that
//   swaps its element): the largest one again, at the next frame.
// - Its frames: each read only when the video has moved on since the last (`currentTime`), drawn into a canvas of the
//   size Margin.app asked for (its pixels on screen, at most the video's own) and encoded there; a key frame every 2 s
//   and whenever Margin.app asks (a new window, a resize). The clock that reads them is the video's own
//   (requestVideoFrameCallback: `schedule`), with a timer at the frame rate besides: a sampling clock, never a wait
//   before acting.
// - A video it may not read (another site's without CORS, DRM): `unavailable` said once ('protected'), no frames; its
//   state and buttons still work (Margin.app shows its title over its artwork).
// - Cost: one VideoFrame, one canvas draw and one encode per frame shown; nothing while paused (no frame changes).

/** `itemId`: the Margin.app item it was started for, said with each frame and word so a copy whose background started
 * again since (every tab with a new id, nothing remembered) still knows whose they are (background/hosted.ts pipAgain). */
export type PipStart = { width?: number, height?: number, fps?: number, itemId?: string };
export type PipCommand = 'toggle' | 'play' | 'pause' | 'seek' | 'skip' | 'mute' | 'rate' | 'keyframe' | 'size';
export const PIP_COMMANDS: readonly PipCommand[] = ['toggle', 'play', 'pause', 'seek', 'skip', 'mute', 'rate', 'keyframe', 'size'];
/** How a frame came (Margin's log, the core's pip.rs: where frames stopped, hop by hop): `at` when its page sent it
 * (the wall clock, shared with the copy and Margin.app), `gap` ms since the frame read before it, `by` what read it (the
 * video's own frames, the backup timer, a media event, Margin.app's ask), `hidden` its tab hidden, `waited` how long
 * the chunk before it waited for the copy's background to take it. */
export type PipFlow = { at: number, gap: number, by: 'video' | 'timer' | 'event' | 'ask', hidden: boolean, waited: number };
export type PipChunk = { seq: number, key: boolean, ts: number, data: string, width: number, height: number, codec: string, flow: PipFlow, itemId?: string };
export type PipState = {
  playing: boolean, ended: boolean, muted: boolean, rate: number, time: number, duration: number | null, aspect: number,
  unavailable: null | 'protected' | 'unsupported' | 'gone', title: string, itemId?: string,
};

/** The codec Margin's window decodes: H.264 constrained baseline, level 4.0 (up to 2048×1024; no frames reordered, so a frame is out of the decoder as the next comes in). */
export const PIP_CODEC = 'avc1.42e028';
const KEY_EVERY_MS = 2000;
const STATE_EVERY_MS = 1000;
/** The backup clock's period (the video's own frames are the clock; this reads one when they don't come). */
const BACKUP_MS = 250;
/** The longest side encoded (its pixels on screen at most, and never more than this). */
export const PIP_MAX_SIDE = 1920;

const playingNow = (v: HTMLVideoElement) => !v.paused && !v.ended && v.readyState >= 2;
const area = (v: HTMLVideoElement) => { const r = v.getBoundingClientRect(); return Math.max(0, r.width) * Math.max(0, r.height); };

const withSound = (v: HTMLVideoElement) => !v.muted && v.volume !== 0;

/** The video picture in picture shows from a page: the largest playing with sound, else the largest playing (a page's
 * muted one, as a muted ad or preview may be larger), else the largest with a picture. */
export function pickVideo(doc: Document): HTMLVideoElement | null {
  const all = [...doc.querySelectorAll('video')] as HTMLVideoElement[];
  const pictured = all.filter((v) => v.videoWidth > 0 && v.videoHeight > 0);
  const best = (list: HTMLVideoElement[]) => list.reduce<HTMLVideoElement | null>((a, v) => (!a || area(v) > area(a) ? v : a), null);
  const playing = pictured.filter(playingNow);
  return best(playing.filter(withSound)) ?? best(playing) ?? best(pictured);
}

/** Whether a video plays worth a picture in picture: its own picture, at least 160×90 on the page. */
export function showsVideo(v: HTMLVideoElement): boolean {
  if (!playingNow(v) || !(v.videoWidth > 0 && v.videoHeight > 0)) return false;
  const r = v.getBoundingClientRect();
  return r.width >= 160 && r.height >= 90;
}

/** Whether a page plays a video worth a picture in picture (the one `pickVideo` takes). */
export function playsVideo(doc: Document): boolean {
  const v = pickVideo(doc);
  return !!v && showsVideo(v);
}

/** An even size within the video's own and `PIP_MAX_SIDE`, of the video's shape, about `want` (Margin's pixels). */
export function encodeSize(video: { videoWidth: number, videoHeight: number }, want: { width?: number, height?: number }): { width: number, height: number } {
  const vw = Math.max(2, video.videoWidth || 2), vh = Math.max(2, video.videoHeight || 2);
  const aspect = vw / vh;
  let w = Math.min(vw, PIP_MAX_SIDE, Number.isFinite(want.width) && (want.width as number) > 0 ? want.width as number : 960);
  let h = w / aspect;
  if (h > Math.min(vh, PIP_MAX_SIDE)) { h = Math.min(vh, PIP_MAX_SIDE); w = h * aspect; }
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(w), height: even(h) };
}

function base64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

type Env = {
  doc?: Document,
  // (A chunk's send may answer a promise, settled once the copy's background took it: the next frame is read only
  // then, so frames never pile up in a background Safari slows, the one tab switches go through.)
  send: (type: 'pipChunk' | 'pipState', payload: any) => unknown,
  now?: () => number,
  setTimer?: (fn: () => void, ms: number) => unknown,
  clearTimer?: (t: any) => void,
};

export function createPipSource({ doc = document, send, now = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) }: Env) {
  const win = doc.defaultView as (Window & typeof globalThis) | null;
  let video: HTMLVideoElement | null = null;
  let running = false;
  let want: PipStart = {};
  let fps = 30;
  let encoder: any = null;
  let canvas: any = null;
  let ctx: any = null;
  let size = { width: 0, height: 0 };
  let seq = 0;
  let lastKeyAt = -Infinity;
  let keyWanted = true;
  let lastTime = -1;
  let tick: unknown = null;
  let rvfc: number | null = null;
  let stateTimer: unknown = null;
  let lastState = '';
  let unavailable: PipState['unavailable'] = null;
  // Chunks sent and not taken yet by the copy's background: while one is, no frame is read (one skipped is never
  // encoded, so none the decoder needs is lost; the rate follows what the background takes).
  let inFlight = 0;
  // (How each frame came, for its chunk's `flow`: the encoder's outputs come in the order frames went in.)
  const reads: Omit<PipFlow, 'at' | 'waited'>[] = [];
  let lastRead = -1;
  let waited = 0;

  const Encoder = (win as any)?.VideoEncoder as any;
  const Frame = (win as any)?.VideoFrame as any;

  function state(): PipState {
    const v = video;
    const duration = v && Number.isFinite(v.duration) ? v.duration : null;
    const aspect = v && v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 16 / 9;
    return {
      playing: !!v && !v.paused && !v.ended, ended: !!v?.ended, muted: !!v && (v.muted || v.volume === 0),
      rate: v?.playbackRate || 1, time: v ? Math.max(0, v.currentTime || 0) : 0, duration, aspect, unavailable: v ? unavailable : 'gone',
      title: (doc.title || '').trim().slice(0, 140), ...(want.itemId ? { itemId: want.itemId } : {}),
    };
  }
  function tellState(force = false) {
    const s = state();
    // (Its time said at most once a second while it plays; a change of anything else at once.)
    const key = JSON.stringify({ ...s, time: Math.floor(s.time) });
    if (!force && key === lastState) return;
    lastState = key;
    send('pipState', s);
  }

  function closeEncoder() {
    try { if (encoder && encoder.state !== 'closed') encoder.close(); } catch {}
    encoder = null;
    reads.length = 0;
  }
  function openEncoder(): boolean {
    if (!video || !Encoder || !Frame) { unavailable = 'unsupported'; return false; }
    const next = encodeSize(video, want);
    if (encoder && next.width === size.width && next.height === size.height) return true;
    closeEncoder();
    size = next;
    try {
      canvas = new (win as any).OffscreenCanvas(size.width, size.height);
      ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
      encoder = new Encoder({
        output: (chunk: any) => {
          if (!running) return;
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          const read = reads.shift() ?? { gap: 0, by: 'video' as const, hidden: doc.visibilityState === 'hidden' };
          const flow: PipFlow = { ...read, at: Date.now(), waited };
          const sentAt = now();
          const sent: any = send('pipChunk', { seq: ++seq, key: chunk.type === 'key', ts: Math.round(chunk.timestamp), data: base64(bytes), width: size.width, height: size.height, codec: PIP_CODEC, flow, ...(want.itemId ? { itemId: want.itemId } : {}) } satisfies PipChunk);
          if (sent && typeof sent.then === 'function') {
            inFlight++;
            const done = () => { inFlight = Math.max(0, inFlight - 1); waited = Math.round(now() - sentAt); };
            sent.then(done, done);
          }
        },
        error: () => { closeEncoder(); unavailable = 'unsupported'; tellState(true); },
      });
      encoder.configure({ codec: PIP_CODEC, width: size.width, height: size.height, bitrate: Math.round(size.width * size.height * fps * 0.12), framerate: fps, latencyMode: 'realtime', avc: { format: 'annexb' } });
      keyWanted = true;
      return true;
    } catch {
      closeEncoder();
      unavailable = 'unsupported';
      return false;
    }
  }

  /** One frame, if the video moved on since the last (`by`: what asked, for its chunk's `flow`). */
  function capture(by: PipFlow['by'] = 'ask') {
    if (!running) return;
    if (!video || !video.isConnected) {
      video = pickVideo(doc);
      lastTime = -1;
      if (!video) { tellState(); return; }
    }
    tellState();
    if (unavailable || video.readyState < 2) return;
    if (video.currentTime === lastTime && !keyWanted) return;
    if (inFlight > 0) return; // (the last chunk not taken yet: this frame skipped, the next read once it is)
    if (!openEncoder() || !encoder || encoder.encodeQueueSize > 2) return;
    let frame: any = null;
    try {
      frame = new Frame(video, { timestamp: Math.round(video.currentTime * 1e6) });
      ctx.drawImage(frame, 0, 0, size.width, size.height);
    } catch (e: any) {
      // (Another site's video without CORS, or a protected one: its pixels can't be read here.)
      try { frame?.close(); } catch {}
      unavailable = e?.name === 'SecurityError' ? 'protected' : 'unsupported';
      tellState(true);
      return;
    }
    frame.close();
    lastTime = video.currentTime;
    const t = now();
    const key = keyWanted || t - lastKeyAt >= KEY_EVERY_MS;
    let out: any = null;
    let read = false;
    try {
      out = new Frame(canvas, { timestamp: Math.round(t * 1000) });
      // (Its read said before it goes in: an encoder may give it out at once.)
      reads.push({ gap: lastRead < 0 ? 0 : Math.round(t - lastRead), by, hidden: doc.visibilityState === 'hidden' });
      if (reads.length > 8) reads.shift();
      read = true;
      encoder.encode(out, { keyFrame: key });
      lastRead = t;
      if (key) { lastKeyAt = t; keyWanted = false; }
    } catch {
      if (read) reads.pop();
      unavailable = 'unsupported';
      tellState(true);
    } finally {
      try { out?.close(); } catch {}
    }
  }

  // The clock: the video's own frames (requestVideoFrameCallback), which Safari goes on calling while the tab is
  // hidden and its video plays with sound (measured 2026-12-05: about 28 a second in a hidden tab, while its timers ran
  // once a second; with Safari left, 3 a second from about a minute on unless the copy keeps Safari from slowing its
  // pages, which it does while frames come: background/link.ts `awake`); a timer four times a second besides, for a key frame asked while it's paused and an engine without it
  // (WebKit throttles it to about once a second in a hidden tab: a frame read then only if the video moved on).
  function schedule() {
    if (!running) return;
    const v = video;
    if (v && rvfc == null && typeof (v as any).requestVideoFrameCallback === 'function' && playingNow(v)) {
      rvfc = (v as any).requestVideoFrameCallback(() => { rvfc = null; capture('video'); schedule(); });
    }
    if (tick == null) tick = setTimer(() => { tick = null; if (rvfc == null || keyWanted) capture('timer'); schedule(); }, BACKUP_MS);
  }
  function unschedule() {
    if (tick != null) { clearTimer(tick); tick = null; }
    if (rvfc != null && video) { try { (video as any).cancelVideoFrameCallback(rvfc); } catch {} }
    rvfc = null;
  }
  const onMedia = (e: Event) => {
    if (!running || e.target !== video) return;
    tellState();
    if (e.type === 'play' || e.type === 'playing' || e.type === 'seeked') { keyWanted = e.type === 'seeked' || keyWanted; capture('event'); schedule(); }
  };
  const onVisibility = () => { if (running) { unschedule(); schedule(); } };
  const EVENTS = ['play', 'playing', 'pause', 'ended', 'seeked', 'volumechange', 'loadedmetadata', 'emptied', 'resize'];

  return {
    get running() { return running; },
    /** Starts (or, running, takes the new size): false when there's no video. */
    start(opts: PipStart = {}): boolean {
      want = { ...want, ...opts };
      fps = Math.max(10, Math.min(60, Number(opts.fps) || fps));
      if (running) { keyWanted = true; return !!video; }
      video = pickVideo(doc);
      if (!video) return false;
      running = true;
      unavailable = null;
      seq = 0;
      lastTime = -1;
      lastRead = -1;
      waited = 0;
      keyWanted = true;
      for (const type of EVENTS) doc.addEventListener(type, onMedia, true);
      doc.addEventListener('visibilitychange', onVisibility);
      tellState(true);
      stateTimer = setTimer(function every() { if (!running) return; tellState(); stateTimer = setTimer(every, STATE_EVERY_MS); }, STATE_EVERY_MS);
      capture();
      schedule();
      return true;
    },
    stop() {
      if (!running) return;
      running = false;
      unschedule();
      if (stateTimer != null) { clearTimer(stateTimer); stateTimer = null; }
      for (const type of EVENTS) doc.removeEventListener(type, onMedia, true);
      doc.removeEventListener('visibilitychange', onVisibility);
      closeEncoder();
      canvas = null; ctx = null; video = null; size = { width: 0, height: 0 }; lastState = '';
    },
    /** The person's buttons in Margin's window. */
    command(cmd: unknown, arg?: unknown): boolean {
      if (!PIP_COMMANDS.includes(cmd as PipCommand)) return false;
      const v = video ?? pickVideo(doc);
      if (!v) return false;
      const n = typeof arg === 'number' && Number.isFinite(arg) ? arg : null;
      switch (cmd as PipCommand) {
        case 'toggle':
          if (!v.paused && !v.ended) v.pause();
          else { if (v.ended) v.currentTime = 0; void Promise.resolve(v.play()).catch(() => {}); }
          break;
        case 'play': void Promise.resolve(v.play()).catch(() => {}); break;
        case 'pause': v.pause(); break;
        case 'seek': if (n == null) return false; v.currentTime = Math.max(0, Number.isFinite(v.duration) ? Math.min(v.duration, n) : n); break;
        case 'skip': if (n == null) return false; v.currentTime = Math.max(0, Number.isFinite(v.duration) ? Math.min(v.duration, v.currentTime + n) : v.currentTime + n); break;
        case 'rate':
          if (n == null || n < .25 || n > 4) return false;
          v.playbackRate = n;
          break;
        case 'mute':
          if (v.volume === 0) { v.volume = 1; v.muted = false; }
          else v.muted = !v.muted;
          break;
        case 'keyframe': keyWanted = true; capture(); break;
        case 'size': {
          const s = arg as { width?: unknown, height?: unknown } | null;
          if (!s || typeof s !== 'object') return false;
          want = { ...want, width: Number(s.width) || want.width, height: Number(s.height) || want.height };
          keyWanted = true;
          capture();
          break;
        }
      }
      tellState(true);
      return true;
    },
  };
}
