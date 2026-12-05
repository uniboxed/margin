// Picture in picture in Margin's window (docs/PICTURE-IN-PICTURE.md): a web item's video, small, over everything else
// in the window, as Margin.app's core says (its `pip` push: what it is, null when it's gone) and with the frames its page
// sends (`pipFrame`: H.264 from the page's own encoder, content/pip.ts), decoded here (WebCodecs, the Mac's hardware
// decoder) into a canvas. Margin's own element, outside the theme (`<m-pip>`, appended to the document; themes may
// restyle it with rules on `m-pip`), like the preview's bar: its box takes the pointer (`rect`, the overlay's hits).
//
// What the person can do with it (Arc's picture in picture as the model: the numbers in pip-motion.ts):
// - **Move it**: drag it anywhere (or two fingers on it, the trackpad's scroll); let go, it glides on the spring to
//   the corner nearest where the throw would end; thrown past the left or right edge, it tucks there (a strip shows,
//   a click brings it back).
// - **Resize it**: pinch on it (the trackpad's magnify, or ⌃ with two fingers), between its least and largest width;
//   the corner it rests at stays put.
// - **Its buttons** (shown while the pointer is over it, or while it's paused): Back to Tab, close, play or pause,
//   10 s back and on, mute, and the scrubber with the time.
// - A double-click: back to the tab.
// Reduce Motion: no glide (placed at once), no fade.
import {
  PIP, type Box, type Point, type Rest, clampWidth, createVelocity, defaultWidth, glide, keepWithin, pinched, restFor,
  restPoint, sizeAt,
} from './pip-motion.ts';

export type PipView = {
  id: number, title: string, host: string, manual: boolean,
  playing?: boolean, ended?: boolean, muted?: boolean, time?: number, duration?: number | null, aspect?: number,
  unavailable?: null | 'protected' | 'unsupported',
};
export type PipFrame = { key: boolean, ts: number, seq: number, width: number, height: number, codec: string, data: string };

type Env = {
  doc: Document,
  /** Margin.app's (host.perform): `pip.toggle`, `pip.seek`, …, `pip.back`, `pip.close`, `pip.size`, `pip.keyframe`. */
  perform: (name: string, arg?: Record<string, unknown>) => unknown,
  /** The page area now, in the window's CSS pixels; null: none (nothing hosted). */
  area: () => Box | null,
  /** Its box moved: the overlay's hits measured again (so the pointer over it is Margin's). */
  moved: () => void,
  now?: () => number,
  raf?: (fn: (t: number) => void) => unknown,
  caf?: (id: unknown) => void,
  reducedMotion?: () => boolean,
};

const STYLE = `
m-pip[hidden]{display:none}
m-pip{position:fixed;left:0;top:0;z-index:2147483620;display:block;box-sizing:border-box;border-radius:10px;overflow:hidden;background:#000;color:#fff;
  box-shadow:0 10px 30px rgba(0,0,0,.35),0 0 0 .5px rgba(255,255,255,.18);touch-action:none;user-select:none;-webkit-user-select:none;cursor:default;
  font:500 12px/1.2 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;contain:strict;will-change:transform;animation:m-pip-in .18s cubic-bezier(.2,.8,.2,1) both}
m-pip[m-closing]{animation:m-pip-out .14s cubic-bezier(.4,0,1,1) both;pointer-events:none}
m-pip canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
m-pip [m-pip-poster]{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:12px;text-align:center;background:linear-gradient(#1c1c1e,#000)}
m-pip[m-unavailable] [m-pip-poster],m-pip[m-waiting] [m-pip-poster]{display:flex}
m-pip [m-pip-poster] b{font-weight:600;font-size:13px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
m-pip [m-pip-poster] span{opacity:.7}
m-pip [m-pip-controls]{position:absolute;inset:0;opacity:0;transition:opacity .16s ease;background:linear-gradient(rgba(0,0,0,.45),transparent 34%,transparent 62%,rgba(0,0,0,.55))}
m-pip:is(:hover:not([m-hover-off]),[m-hover],[m-paused],[m-dragging]) [m-pip-controls]{opacity:1}
m-pip[m-dragging] [m-pip-controls] button{pointer-events:none}
m-pip button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;color:#fff;border-radius:999px;cursor:default}
m-pip button:is(:hover:not([m-hover-off]),[m-hover]){background:rgba(255,255,255,.18)}
m-pip button:active{transform:scale(.94)}
m-pip button svg{width:16px;height:16px;fill:currentColor;display:block}
m-pip [m-pip-top]{position:absolute;left:6px;right:6px;top:6px;display:flex;align-items:center;gap:4px}
m-pip [m-pip-top] [m-pip-back]{height:24px;padding:0 9px 0 7px;gap:5px;max-width:calc(100% - 40px);background:rgba(0,0,0,.35)}
m-pip [m-pip-back] span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
m-pip [m-pip-top] [m-pip-close]{margin-left:auto;width:24px;height:24px;background:rgba(0,0,0,.35)}
m-pip [m-pip-middle]{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);display:flex;align-items:center;justify-content:center;gap:14px}
m-pip [m-pip-middle] button{width:34px;height:34px}
m-pip [m-pip-middle] [m-pip-play]{width:44px;height:44px;background:rgba(0,0,0,.35)}
m-pip [m-pip-middle] [m-pip-play] svg{width:22px;height:22px}
m-pip [m-pip-bottom]{position:absolute;left:10px;right:8px;bottom:6px;display:flex;align-items:center;gap:8px}
m-pip [m-pip-time]{font-variant-numeric:tabular-nums;opacity:.85;flex:none}
m-pip [m-pip-scrub]{flex:1 1 auto;height:16px;display:flex;align-items:center;cursor:default}
m-pip [m-pip-scrub] i{display:block;flex:1;height:4px;border-radius:2px;background:rgba(255,255,255,.3);overflow:hidden}
m-pip [m-pip-scrub] i b{display:block;height:100%;width:var(--m-pip-progress,0%);background:#fff;border-radius:2px}
m-pip [m-pip-mute]{width:24px;height:24px;flex:none}
m-pip[m-small] [m-pip-middle] [m-pip-skip],m-pip[m-small] [m-pip-time],m-pip[m-small] [m-pip-back] span{display:none}
m-pip[m-tucked] [m-pip-controls]{display:none}
m-pip [m-pip-tab]{position:absolute;top:0;bottom:0;width:${PIP.tuckedStrip}px;display:none;align-items:center;justify-content:center;background:rgba(28,28,30,.82)}
m-pip[m-tucked="left"] [m-pip-tab]{right:0;display:flex}
m-pip[m-tucked="right"] [m-pip-tab]{left:0;display:flex}
m-pip[m-tucked="right"] [m-pip-tab] svg{transform:scaleX(-1)}
@keyframes m-pip-in{from{opacity:0;scale:.92}to{opacity:1;scale:1}}
@keyframes m-pip-out{from{opacity:1;scale:1}to{opacity:0;scale:.92}}
@media (prefers-reduced-motion:reduce){m-pip{animation-name:m-pip-fade}m-pip[m-closing]{animation:none;opacity:0}}
@keyframes m-pip-fade{from{opacity:0}to{opacity:1}}
`;

// SF-like glyphs, drawn here (no icon font): play, pause, 10 s back and on, close, back to the tab, speaker, chevron.
const ICON: Record<string, string> = {
  play: '<path d="M5 3.2v9.6c0 .6.6.9 1.1.6l7.6-4.8c.5-.3.5-.9 0-1.2L6.1 2.6C5.6 2.3 5 2.6 5 3.2z"/>',
  pause: '<path d="M4 3h2.6v10H4zM9.4 3H12v10H9.4z"/>',
  back10: '<path d="M8 2.5V1L5 3.5 8 6V4.5a4.5 4.5 0 1 1-4.5 4.5H2A6 6 0 1 0 8 2.5z"/><text x="8" y="11.2" font-size="5.2" text-anchor="middle" font-family="-apple-system,system-ui" font-weight="700">10</text>',
  fwd10: '<path d="M8 2.5V1l3 2.5L8 6V4.5A4.5 4.5 0 1 0 12.5 9H14a6 6 0 1 1-6-6.5z"/><text x="8" y="11.2" font-size="5.2" text-anchor="middle" font-family="-apple-system,system-ui" font-weight="700">10</text>',
  close: '<path d="M4.2 3.1 8 6.9l3.8-3.8 1.1 1.1L9.1 8l3.8 3.8-1.1 1.1L8 9.1l-3.8 3.8-1.1-1.1L6.9 8 3.1 4.2z"/>',
  tab: '<path d="M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12.5zm1.5 0v9h9v-9zM5 9.8 8.8 6H6.5V4.8h4.3v4.3H9.6V6.8L5.8 10.6z"/>',
  sound: '<path d="M2 6h2.5L8 3v10L4.5 10H2zM10 5.2a4 4 0 0 1 0 5.6l-.9-.9a2.7 2.7 0 0 0 0-3.8zm1.8-1.8a6.5 6.5 0 0 1 0 9.2l-.9-.9a5.2 5.2 0 0 0 0-7.4z"/>',
  muted: '<path d="M2 6h2.5L8 3v10L4.5 10H2zM10 5.9l.9-.9L12.4 6.5 13.9 5l.9.9-1.5 1.5 1.5 1.5-.9.9-1.5-1.5-1.5 1.5-.9-.9 1.5-1.5z"/>',
  chevron: '<path d="M10.5 2.5 5 8l5.5 5.5 1-1L7 8l4.5-4.5z"/>',
};
const svg = (name: string) => `<svg viewBox="0 0 16 16" aria-hidden="true">${ICON[name] ?? ''}</svg>`;

/** The wheel quiet this many display frames: the fingers lifted (when no phase says so). */
const WHEEL_QUIET_FRAMES = 10;

const clock = (s: number) => {
  const t = Math.max(0, Math.floor(Number.isFinite(s) ? s : 0));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

function bytesOf(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function createPip({ doc, perform, area, moved, now = () => performance.now(), raf = (fn) => requestAnimationFrame(fn), caf = (id) => cancelAnimationFrame(id as number), reducedMotion = () => !!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches }: Env) {
  const win = doc.defaultView as (Window & typeof globalThis);
  let el: HTMLElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let view: PipView | null = null;
  let box: Box = { left: 0, top: 0, width: 0, height: 0 };
  let rest: Rest = { corner: 'br', tucked: null };
  let width: number | null = null; // the person's own width, kept while the window's page lives
  let aspect = PIP.aspect;
  let motion: unknown = null;
  let decoder: any = null;
  let decoding: { codec: string, width: number, height: number } | null = null;
  let needKey = true;
  let keyAskedAt = -Infinity;
  let closing: unknown = null;
  let sizeSaid = '';
  // The time shown: the page's, moved on with the clock while it plays (said once a second).
  let timeAt = { time: 0, at: 0 };

  function style() {
    if (doc.getElementById('m-pip-style')) return;
    const s = doc.createElement('style');
    s.id = 'm-pip-style';
    s.textContent = STYLE;
    (doc.head ?? doc.documentElement).appendChild(s);
  }

  function build() {
    style();
    const e = doc.createElement('m-pip');
    e.setAttribute('role', 'group');
    e.setAttribute('aria-label', 'Picture in picture');
    e.innerHTML = `<canvas></canvas>
      <div m-pip-poster><b></b><span></span></div>
      <div m-pip-tab>${svg('chevron')}</div>
      <div m-pip-controls>
        <div m-pip-top><button m-pip-back title="Back to Tab">${svg('tab')}<span>Back to Tab</span></button><button m-pip-close title="Close">${svg('close')}</button></div>
        <div m-pip-middle><button m-pip-skip="-10" title="Back 10 seconds">${svg('back10')}</button><button m-pip-play title="Play">${svg('play')}</button><button m-pip-skip="10" title="Forward 10 seconds">${svg('fwd10')}</button></div>
        <div m-pip-bottom><span m-pip-time>0:00</span><div m-pip-scrub title="Seek"><i><b></b></i></div><button m-pip-mute title="Mute">${svg('sound')}</button></div>
      </div>`;
    canvas = e.querySelector('canvas');
    ctx = canvas?.getContext('2d', { alpha: false }) ?? null;
    listen(e);
    doc.body.appendChild(e);
    return e;
  }

  // ---- placing ----------------------------------------------------------------------------------------------------

  function place(b: Box) {
    box = b;
    if (!el) return;
    el.style.transform = `translate3d(${b.left}px,${b.top}px,0)`;
    el.style.width = `${b.width}px`;
    el.style.height = `${b.height}px`;
    el.toggleAttribute('m-small', b.width < 280);
  }
  // Its canvas's pixels: its box's, set once a size settles (a pinch stretches the last ones meanwhile). A canvas
  // given a new size is cleared, so what it showed is drawn into it again (a paused video sends nothing new).
  function sizeCanvas() {
    if (!canvas || !ctx) return;
    const dpr = win.devicePixelRatio || 1;
    const w = Math.max(2, Math.round(box.width * dpr)), h = Math.max(2, Math.round(box.height * dpr));
    if (canvas.width === w && canvas.height === h) return;
    let copy: HTMLCanvasElement | null = null;
    if (!el?.hasAttribute('m-waiting')) {
      copy = doc.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext('2d')?.drawImage(canvas, 0, 0);
    }
    canvas.width = w;
    canvas.height = h;
    if (copy) ctx.drawImage(copy, 0, 0, w, h);
  }
  function sizeNow(): { width: number, height: number } {
    const a = area();
    return sizeAt(a ? clampWidth(a, aspect, width ?? defaultWidth(a, aspect)) : (width ?? PIP.defaultMin), aspect);
  }
  function restBox(): Box | null {
    const a = area();
    if (!a) return null;
    const s = sizeNow();
    const p = restPoint(a, s, rest);
    return { left: p.x, top: p.y, ...s };
  }
  /** Its pixels on screen, said to its page (the frames' size), once its size settles. */
  function saySize() {
    sizeCanvas();
    const dpr = win.devicePixelRatio || 1;
    const w = Math.round(box.width * dpr), h = Math.round(box.height * dpr);
    const said = `${w}x${h}`;
    if (said === sizeSaid || w < 16 || h < 16) return;
    sizeSaid = said;
    perform('pip.size', { width: w, height: h });
  }

  function stopMotion() { if (motion != null) { caf(motion); motion = null; } }
  /** To its rest, on the spring from where it is at `velocity`; at once with Reduce Motion. */
  function settle(velocity: Point = { x: 0, y: 0 }) {
    stopMotion();
    const to = restBox();
    if (!to || !el) return;
    el.setAttribute('m-tucked', rest.tucked ?? '');
    if (!rest.tucked) el.removeAttribute('m-tucked');
    if (reducedMotion() || box.width === 0) { place(to); moved(); saySize(); return; }
    const g = glide(box, to, velocity);
    const start = now();
    const step = () => {
      const { box: b, done } = g.at((now() - start) / 1000);
      place(b);
      moved();
      if (done) { motion = null; saySize(); return; }
      motion = raf(step);
    };
    motion = raf(step);
  }

  // ---- the pointer ------------------------------------------------------------------------------------------------

  let drag: null | { id: number, from: Point, start: Box, moved: boolean } = null;
  const velocity = createVelocity();
  let pinch: null | { start: Box, anchor: Point } = null;
  let wheel: null | { start: Box, dx: number, dy: number } = null;
  let wheelLifted = false;

  function buttonOf(t: EventTarget | null): HTMLElement | null {
    const b = (t as Element | null)?.closest?.('button, [m-pip-scrub]');
    return b && el?.contains(b) ? b as HTMLElement : null;
  }

  function listen(e: HTMLElement) {
    // (A press anywhere on it may be a drag, its buttons too: past 3 px it's a drag, and the button's click is never
    // made; the scrubber drags its time instead. A press that stays put is the button's click.)
    let dragged = false;
    e.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      if ((ev.target as Element | null)?.closest?.('[m-pip-scrub]')) return;
      stopMotion();
      dragged = false;
      drag = { id: ev.pointerId, from: { x: ev.clientX, y: ev.clientY }, start: { ...box }, moved: false };
      velocity.reset();
      velocity.add(now(), ev.clientX, ev.clientY);
      if (!buttonOf(ev.target)) ev.preventDefault();
      // (Its moves and release heard on the document: a quick throw leaves its box before it's a drag.)
      doc.addEventListener('pointermove', onMove);
      doc.addEventListener('pointerup', up);
      doc.addEventListener('pointercancel', up);
    });
    const onMove = (ev: PointerEvent) => {
      if (!drag || ev.pointerId !== drag.id) return;
      const dx = ev.clientX - drag.from.x, dy = ev.clientY - drag.from.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      if (!drag.moved) {
        drag.moved = true;
        dragged = true;
        e.setAttribute('m-dragging', '');
        e.removeAttribute('m-tucked');
      }
      velocity.add(now(), ev.clientX, ev.clientY);
      place({ ...drag.start, left: drag.start.left + dx, top: drag.start.top + dy });
    };
    const up = (ev: PointerEvent) => {
      if (!drag || ev.pointerId !== drag.id) return;
      doc.removeEventListener('pointermove', onMove);
      doc.removeEventListener('pointerup', up);
      doc.removeEventListener('pointercancel', up);
      const d = drag;
      drag = null;
      e.removeAttribute('m-dragging');
      const a = area();
      if (!d.moved) {
        // A click on a tucked one brings it out to its side's corner.
        if (rest.tucked) { rest = { corner: rest.corner, tucked: null }; settle(); }
        return;
      }
      if (!a) return;
      const v = velocity.get(now());
      rest = restFor(a, box, { x: box.left, y: box.top }, v);
      settle(v);
    };
    e.addEventListener('dblclick', (ev) => { if (!buttonOf(ev.target) && !rest.tucked) perform('pip.back'); });

    // Its buttons.
    e.addEventListener('click', (ev) => {
      // (The click that ends a drag: no button's.)
      if (dragged) { dragged = false; return; }
      const b = buttonOf(ev.target);
      if (!b || rest.tucked) return;
      ev.stopPropagation();
      if (b.hasAttribute('m-pip-back')) perform('pip.back');
      else if (b.hasAttribute('m-pip-close')) close(true);
      else if (b.hasAttribute('m-pip-play')) { perform('pip.toggle'); if (view) show({ ...view, playing: !(view.playing && !view.ended) }); }
      else if (b.hasAttribute('m-pip-skip')) perform('pip.skip', { arg: Number(b.getAttribute('m-pip-skip')) || 0 });
      else if (b.hasAttribute('m-pip-mute')) { perform('pip.mute'); if (view) show({ ...view, muted: !view.muted }); }
      else if (b.hasAttribute('m-pip-scrub')) seekAt(ev.clientX, b);
    });

    // Two fingers on it: moved as a drag (the trackpad's own phases, the app's `wheelPhase`, say when they lift).
    e.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      if (ev.ctrlKey) {
        // (A pinch as Chromium and WebKit's wheel say it: ⌃ with the scale in deltaY.)
        const a = area();
        if (!a) return;
        stopMotion();
        const scale = Math.exp(-ev.deltaY / 100);
        place(pinched(a, aspect, box, { x: ev.clientX, y: ev.clientY }, scale));
        width = box.width;
        pinchEnded();
        return;
      }
      // (After the fingers lift, the momentum's wheel: the spring has it.)
      if (wheelLifted) return;
      if (rest.tucked && !wheel) e.removeAttribute('m-tucked');
      stopMotion();
      if (!wheel) { wheel = { start: { ...box }, dx: 0, dy: 0 }; velocity.reset(); }
      wheel.dx -= ev.deltaX;
      wheel.dy -= ev.deltaY;
      velocity.add(now(), wheel.dx, wheel.dy);
      place({ ...wheel.start, left: wheel.start.left + wheel.dx, top: wheel.start.top + wheel.dy });
      watchWheel();
    }, { passive: false });
    // The fingers' lift, when the app's phase never says it (a mouse's wheel, a phase lost): the wheel quiet for
    // WHEEL_QUIET_FRAMES of the display's frames.
    let quietFrames = 0;
    let quietWatch: unknown = null;
    const watchWheel = () => {
      quietFrames = 0;
      if (quietWatch != null) return;
      const step = () => {
        quietWatch = null;
        if (!wheel) return;
        if (++quietFrames >= WHEEL_QUIET_FRAMES) { wheelEnded(); return; }
        quietWatch = raf(step);
      };
      quietWatch = raf(step);
    };
    doc.addEventListener('m-wheel-phase', (ev: Event) => {
      const phase = (ev as CustomEvent).detail?.phase;
      if (phase === 'began' || phase === 'mayBegin' || phase === 'momentumEnd') wheelLifted = false;
      if (!wheel || (phase !== 'ended' && phase !== 'cancelled')) return;
      wheelLifted = true;
      wheelEnded();
    });

    // The trackpad's pinch (WebKit's gesture events).
    e.addEventListener('gesturestart', (ev: any) => {
      ev.preventDefault();
      stopMotion();
      pinch = { start: { ...box }, anchor: { x: ev.clientX ?? box.left + box.width / 2, y: ev.clientY ?? box.top + box.height / 2 } };
    });
    e.addEventListener('gesturechange', (ev: any) => {
      ev.preventDefault();
      const a = area();
      if (!pinch || !a) return;
      place(pinched(a, aspect, pinch.start, pinch.anchor, Number(ev.scale) || 1));
    });
    e.addEventListener('gestureend', (ev: any) => {
      ev.preventDefault();
      if (!pinch) return;
      pinch = null;
      width = box.width;
      pinchEnded();
    });
  }

  // The fingers lifted (or the wheel went quiet): a throw from their last moves (the momentum after them is the
  // spring's, not the wheel's).
  function wheelEnded() {
    if (!wheel) return;
    const v = velocity.get(now());
    wheel = null;
    const a = area();
    if (!a) return;
    rest = restFor(a, box, { x: box.left, y: box.top }, v);
    settle(v);
  }

  // A pinch over: it rests at the corner nearest it now (the size kept).
  function pinchEnded() {
    const a = area();
    if (!a) return;
    // (Never tucked by a pinch: the corner nearest its middle.)
    rest = { corner: restFor(a, box, { x: box.left, y: box.top }, { x: 0, y: 0 }).corner, tucked: null };
    settle();
  }

  function seekAt(x: number, scrub: HTMLElement) {
    const d = view?.duration;
    if (!d || !Number.isFinite(d)) return;
    const r = scrub.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (x - r.left) / Math.max(1, r.width)));
    perform('pip.seek', { arg: f * d });
    timeAt = { time: f * d, at: now() };
    drawTime();
  }

  // ---- what it shows ----------------------------------------------------------------------------------------------

  let ticking: unknown = null;
  function drawTime() {
    if (!el || !view) return;
    const t = view.playing && !view.ended ? timeAt.time + (now() - timeAt.at) / 1000 : timeAt.time;
    const d = view.duration ?? null;
    const shown = d ? Math.min(d, t) : t;
    const time = el.querySelector('[m-pip-time]');
    if (time) time.textContent = d ? `${clock(shown)} / ${clock(d)}` : clock(shown);
    el.style.setProperty('--m-pip-progress', d ? `${(shown / d) * 100}%` : '0%');
  }
  // (The time moves on each second while it plays and its buttons show: a second's timer, only then.)
  function tickTime() {
    if (ticking != null) return;
    const go = () => {
      ticking = null;
      if (!el || !view?.playing) return;
      drawTime();
      ticking = win.setTimeout(go, 1000);
    };
    ticking = win.setTimeout(go, 1000);
  }

  /** The core's word: what it is (null: gone, faded out). */
  function show(next: PipView | null) {
    if (!next) return close(false);
    if (closing != null) { win.clearTimeout(closing as number); closing = null; el?.remove(); el = null; }
    const fresh = !el;
    const was = view;
    view = next;
    if (fresh) el = build();
    const e = el as HTMLElement;
    e.removeAttribute('m-closing');
    const newAspect = typeof next.aspect === 'number' && next.aspect > 0.2 && next.aspect < 5 ? next.aspect : aspect;
    const aspectChanged = Math.abs(newAspect - aspect) > 0.01;
    aspect = newAspect;
    e.toggleAttribute('m-paused', next.playing === false);
    e.toggleAttribute('m-unavailable', !!next.unavailable);
    if (fresh) e.setAttribute('m-waiting', '');
    const back = e.querySelector('[m-pip-back] span');
    if (back) back.textContent = 'Back to Tab';
    const back2 = e.querySelector('[m-pip-back]');
    back2?.setAttribute('title', `Back to ${next.title || next.host || 'the tab'}`);
    const poster = e.querySelector('[m-pip-poster]');
    if (poster) {
      (poster.querySelector('b') as HTMLElement).textContent = next.title || next.host || '';
      (poster.querySelector('span') as HTMLElement).textContent = next.unavailable ? 'This video can\'t be shown here' : next.host || '';
    }
    const play = e.querySelector('[m-pip-play]');
    if (play) {
      const playing = next.playing === true && !next.ended;
      play.innerHTML = svg(playing ? 'pause' : 'play');
      play.setAttribute('title', playing ? 'Pause' : next.ended ? 'Play again' : 'Play');
    }
    const mute = e.querySelector('[m-pip-mute]');
    if (mute) { mute.innerHTML = svg(next.muted ? 'muted' : 'sound'); mute.setAttribute('title', next.muted ? 'Unmute' : 'Mute'); }
    if (typeof next.time === 'number' && Number.isFinite(next.time)) timeAt = { time: next.time, at: now() };
    drawTime();
    if (next.playing) tickTime();
    if (fresh) {
      const a = area();
      // (No page area of its own here, Margin's tile beside a hosted window: hidden until there is one.)
      e.hidden = !a;
      if (a) {
        const s = sizeNow();
        const p = restPoint(a, s, rest);
        place({ left: p.x, top: p.y, ...s });
      }
      moved();
      saySize();
    } else if (aspectChanged && !drag && !pinch && !wheel) {
      settle();
    }
    if (!was || was.id !== next.id) { needKey = true; }
    // Paused (or ended): the frames stop, so the decoder's last one is let out (WebKit's holds a frame until the next
    // comes); a flushed decoder takes a key frame next, asked for as it plays again.
    if (was?.playing && !next.playing) flushDecoder();
    if (!was?.playing && next.playing && needKey) askKey();
  }

  /** Gone: faded out (`ask`: the person's close, told to the core). */
  function close(ask: boolean) {
    if (ask) perform('pip.close');
    stopMotion();
    view = null;
    drag = null; pinch = null; wheel = null;
    resetDecoder();
    if (ticking != null) { win.clearTimeout(ticking as number); ticking = null; }
    if (!el) return;
    const e = el;
    el = null;
    canvas = null; ctx = null;
    sizeSaid = '';
    e.setAttribute('m-closing', '');
    const gone = () => { e.remove(); closing = null; moved(); };
    if (reducedMotion()) return gone();
    let done = false;
    const once = () => { if (done) return; done = true; gone(); };
    e.addEventListener('animationend', once, { once: true });
    // (An animation that never runs, its element hidden: its end never comes. One more frame then, never a guess.)
    closing = win.setTimeout(once, 200);
  }

  // ---- frames -----------------------------------------------------------------------------------------------------

  function resetDecoder() {
    try { if (decoder && decoder.state !== 'closed') decoder.close(); } catch {}
    decoder = null;
    decoding = null;
    needKey = true;
  }
  function flushDecoder() {
    if (!decoder || decoder.state !== 'configured') return;
    const d = decoder;
    needKey = true;
    void Promise.resolve(d.flush()).catch(() => {});
  }
  function askKey() {
    const t = now();
    if (t - keyAskedAt < 1000) return;
    keyAskedAt = t;
    perform('pip.keyframe');
  }

  /** A frame from its page: decoded and drawn (a key frame first after any change). */
  function frame(f: PipFrame) {
    if (!el || !view || typeof f?.data !== 'string') return;
    const Decoder = (win as any).VideoDecoder, Chunk = (win as any).EncodedVideoChunk;
    if (!Decoder || !Chunk) return;
    if (!decoding || decoding.codec !== f.codec || decoding.width !== f.width || decoding.height !== f.height) {
      if (!f.key) { askKey(); return; }
      resetDecoder();
      try {
        decoder = new Decoder({
          output: (vf: any) => {
            try {
              if (ctx && canvas) {
                ctx.drawImage(vf, 0, 0, canvas.width, canvas.height);
                el?.removeAttribute('m-waiting');
              }
            } finally { vf.close(); }
          },
          error: () => { resetDecoder(); askKey(); },
        });
        decoder.configure({ codec: f.codec, codedWidth: f.width, codedHeight: f.height, optimizeForLatency: true });
        decoding = { codec: f.codec, width: f.width, height: f.height };
      } catch { resetDecoder(); return; }
    }
    if (needKey && !f.key) { askKey(); return; }
    // (Behind: frames waiting to be decoded are dropped until the next key frame, never a growing queue.)
    if (decoder.decodeQueueSize > 4 && !f.key) { needKey = true; askKey(); return; }
    try {
      decoder.decode(new Chunk({ type: f.key ? 'key' : 'delta', timestamp: Math.round(f.ts * 1000) || 0, data: bytesOf(f.data) }));
      needKey = false;
    } catch { resetDecoder(); askKey(); }
  }

  /** The page area changed (a resize, the sidebar): at rest there again, its size within bounds. */
  function areaChanged() {
    if (!el || drag || pinch || wheel) return;
    const a = area();
    const hide = !a;
    if (el.hidden !== hide) { el.hidden = hide; moved(); }
    if (!a) return;
    if (width != null) width = keepWithin(a, aspect, width);
    stopMotion();
    const to = restBox();
    if (to) { place(to); moved(); saySize(); }
  }

  return {
    show,
    frame,
    areaChanged,
    /** Its box (`[x, y, width, height]`, CSS pixels) while it's up: the pointer there is Margin's. */
    rect(): number[] | null {
      if (!el || el.hidden || el.hasAttribute('m-closing')) return null;
      return [box.left, box.top, box.width, box.height].map((n) => Math.round(n));
    },
    get shown() { return !!view; },
    /** For the tests. */
    state: () => ({ view, box: { ...box }, rest: { ...rest }, width, decoding, needKey }),
  };
}
