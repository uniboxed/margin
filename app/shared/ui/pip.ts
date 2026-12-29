// Picture in picture's page (docs/PICTURE-IN-PICTURE.md): a web item's video, small, in a floating panel of its own
// that follows the person across Spaces and over full-screen apps (Margin.app's PipPanel.swift: only the panel; where it
// goes, its size, its motion and its look are this page's and pip-motion.ts's). As Margin.app's core says (its `pip`
// push: what it is, null when it's gone), with the frames its page sends (`pipFrame`: H.264 from the page's own
// encoder, content/pip.ts), decoded here (WebCodecs, the Mac's hardware decoder) into a canvas.
//
// Its box is the panel's frame: in the screens' coordinates (points from the top left of the main display, as the
// window server's), each display's visible frame (below the menu bar, clear of the Dock) its area. The page fills the
// panel; `moveTo` asks the app to put the panel at a box, every frame of a drag or a glide.
//
// What the person can do with it (Arc's picture in picture as the model: the numbers in pip-motion.ts):
// - **Move it**: drag it anywhere, to another display too (the app says the press, its moves and its release: `drag`;
//   or two fingers on it, the trackpad's scroll). Two fingers: it stays where they leave it. A drag let go: it stays
//   where it's left; thrown (let go fast), it glides on the spring to the corner of its display nearest where the throw
//   would end. Past the left or right edge, it tucks there (a strip shows, a click brings it back); else it's kept
//   inside its display's visible frame.
// - **Resize it**: pinch on it (the trackpad's magnify, which the app passes as a scale: `pinch`; or ⌃ with two
//   fingers), between its least and largest width: resting in a corner, it grows out of that corner and stays there;
//   left somewhere, about the fingers, and stays there.
// - **Its place kept** (`place`, `keep`: the app keeps it): the next one opens where the last rested, at its width.
// - **Its buttons** (shown while the pointer is over it, or while it's paused): Back to Tab, close, play or pause,
//   10 s back and on, mute, and the scrubber with the time; laid out for its size (Arc's size classes).
// - A double-click: back to the tab.
// Reduce Motion: no glide (placed at once), no fade.
import {
  PIP, type Box, type Place, type Point, type Rest, clampWidth, cornerOf, createVelocity, defaultWidth, glide, inside, keepWithin,
  pinchAnchor, pinched, placeArea, placeOf, restAfterDrag, restAt, restPoint, screenOf, sizeAt, sizeClass,
} from './pip-motion.ts';
import { hoverMarks } from './hover-marks.ts';
import { ownVars, type OwnLook } from './own-tokens.ts';

export type PipView = {
  id: number, title: string, host: string, manual: boolean,
  playing?: boolean, ended?: boolean, muted?: boolean, rate?: number, time?: number, duration?: number | null, aspect?: number,
  unavailable?: null | 'protected' | 'unsupported',
};
export type PipFrame = { key: boolean, ts: number, seq: number, width: number, height: number, codec: string, data: string };

type Env = {
  doc: Document,
  /** Margin.app's: `pip.toggle`, `pip.seek`, …, `pip.back`, `pip.close`, `pip.size`, `pip.keyframe`. */
  perform: (name: string, arg?: Record<string, unknown>) => unknown,
  /** Each display's visible frame now (points, top left of the main display); the first: where it opens. */
  screens: () => Box[],
  /** The panel put at a box (its frame on screen). */
  moveTo: (box: Box) => void,
  /** The panel shown (true) or taken away (false: its close faded out). */
  shown?: (on: boolean) => void,
  /** The place kept from the last one (null: none), and this one's kept as it comes to rest. */
  place?: () => Place | null,
  keep?: (place: Place) => void,
  now?: () => number,
  raf?: (fn: (t: number) => void) => unknown,
  caf?: (id: unknown) => void,
  reducedMotion?: () => boolean,
};

// Its look: Arc's (a black video with a 20% white hairline, rounded; its buttons on glass), its buttons shown where the
// app says the pointer is (`m-hover`: never WebKit's :hover, which sticks in a panel that's never key), with macOS's own glass
// where the web view has the system's materials (`-apple-visual-effect`, Margin.app turns its system appearance on for
// this page), a plain dark fill where not.
const STYLE = `
html,body{margin:0;padding:0;background:transparent;overflow:hidden;width:100%;height:100%}
m-pip{position:fixed;inset:0;display:block;box-sizing:border-box;border-radius:${PIP.radius}px;overflow:hidden;background:#000;color:#fff;
  touch-action:none;user-select:none;-webkit-user-select:none;cursor:default;
  font:500 12px/1.2 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;animation:m-pip-in .18s cubic-bezier(.2,.8,.2,1) both}
m-pip::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 .5px rgba(255,255,255,.2);pointer-events:none}
m-pip[m-closing]{animation:m-pip-out .14s cubic-bezier(.4,0,1,1) both;pointer-events:none}
m-pip canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
@media(prefers-reduced-motion:no-preference){
  m-pip canvas{transition:transform .18s ease-out}
  m-pip[m-dragging] canvas{transform:scale(1.09) rotate(var(--pip-tilt,0deg));transition-duration:.09s}
}
m-pip [m-pip-poster]{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:12px;text-align:center;background:linear-gradient(#1c1c1e,#000)}
m-pip[m-unavailable] [m-pip-poster],m-pip[m-waiting] [m-pip-poster]{display:flex}
m-pip [m-pip-poster] b{font-weight:600;font-size:13px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
m-pip [m-pip-poster] span{opacity:.7}
/* (It can't be shown, its buttons stay: the words right above the ones in the middle, the name given up to them, it's on
   the way back beside the close. The least one: below, in small.) */
m-pip[m-unavailable] [m-pip-poster]{justify-content:flex-end;padding-bottom:0}
m-pip[m-unavailable] [m-pip-poster]::after{content:"";flex:none;height:calc(50% + 28px)}
m-pip[m-unavailable][m-size="large"] [m-pip-poster]::after{height:calc(50% + 36px)}
m-pip[m-unavailable]:is([m-hover],[m-paused],[m-dragging]) [m-pip-poster] b{display:none}
m-pip[m-unavailable][m-size="tiny"] [m-pip-poster]{padding:4px;font-size:10.5px}
m-pip[m-unavailable][m-size="tiny"] [m-pip-poster]::after{height:4px}
m-pip [m-pip-controls]{position:absolute;inset:0;opacity:0;transition:opacity .16s ease;background:linear-gradient(rgba(0,0,0,.35),transparent 30%,transparent 64%,rgba(0,0,0,.5) 88%,rgba(0,0,0,.55))}
m-pip:is([m-hover],[m-paused],[m-dragging]) [m-pip-controls]{opacity:1}
m-pip[m-dragging] [m-pip-controls] button{pointer-events:none}
m-pip button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;color:#fff;border-radius:999px;cursor:default;transition:transform .18s cubic-bezier(.2,.8,.2,1),background-color .12s}
m-pip [m-pip-glass]{background:rgba(28,28,30,.55);-webkit-backdrop-filter:blur(18px) saturate(1.6);backdrop-filter:blur(18px) saturate(1.6);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.2)}
@supports (-apple-visual-effect: -apple-system-glass-material) {
  m-pip [m-pip-glass]{-apple-visual-effect:-apple-system-glass-material;background:transparent;-webkit-backdrop-filter:none;backdrop-filter:none}
}
m-pip button[m-hover]{transform:scale(1.08)}
m-pip button:active{transform:scale(.94)}
m-pip button svg{width:16px;height:16px;fill:currentColor;display:block}
m-pip [m-pip-top]{position:absolute;left:8px;right:8px;top:8px;display:flex;align-items:center;gap:6px}
m-pip [m-pip-top] [m-pip-back]{height:26px;padding:0 10px 0 8px;gap:6px;max-width:calc(100% - 66px)}
m-pip [m-pip-back] span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
m-pip [m-pip-top] :is([m-pip-close],[m-pip-minimize]){width:26px;height:26px;flex:none}
m-pip [m-pip-minimize]{margin-left:auto}
m-pip[m-scrubbing] [m-pip-controls]{opacity:1}
m-pip[m-scrubbing] [m-pip-scrub] i,m-pip [m-pip-scrub][m-hover] i{height:7px}
m-pip [m-pip-scrub] i{transition:height .12s}
m-pip [m-pip-back] svg{flex:none}
m-pip [m-pip-middle]{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);display:flex;align-items:center;justify-content:center;gap:18px}
m-pip [m-pip-middle] button{width:36px;height:36px}
m-pip [m-pip-middle] [m-pip-play]{width:48px;height:48px}
m-pip [m-pip-middle] [m-pip-play] svg{width:22px;height:22px}
m-pip [m-pip-bottom]{position:absolute;left:12px;right:10px;bottom:8px;display:flex;align-items:center;gap:8px}
m-pip [m-pip-time]{font-variant-numeric:tabular-nums;opacity:.9;flex:none;text-shadow:0 1px 2px rgba(0,0,0,.4)}
m-pip [m-pip-bottom] [m-pip-rate]{min-width:34px;padding:3px 5px;font-weight:650;font-variant-numeric:tabular-nums;background:#10101466}
m-pip[m-size="small"] [m-pip-bottom] [m-pip-rate]{display:none}
m-pip [m-pip-scrub]{flex:1 1 auto;height:16px;display:flex;align-items:center;cursor:default}
m-pip [m-pip-scrub] i{display:block;flex:1;height:4px;border-radius:2px;background:rgba(255,255,255,.3);overflow:hidden}
m-pip [m-pip-scrub] i b{display:block;height:100%;width:var(--m-pip-progress,0%);background:#fff;border-radius:2px}
m-pip [m-pip-mute]{width:26px;height:26px;flex:none}
/* (No glass on these two, so a plain ground, or a white film swallows them.) */
m-pip [m-pip-skip]{background:rgba(28,28,30,.5)}
m-pip[m-size="large"] [m-pip-middle] [m-pip-play]{width:60px;height:60px}
m-pip[m-size="large"] [m-pip-middle] [m-pip-play] svg{width:28px;height:28px}
m-pip[m-size="large"] [m-pip-middle] button{width:44px;height:44px}
m-pip[m-size="large"] button svg{width:18px;height:18px}
m-pip:is([m-size="small"],[m-size="tiny"]) :is([m-pip-middle] [m-pip-skip],[m-pip-time],[m-pip-back] span){display:none}
m-pip[m-size="tiny"] :is([m-pip-bottom],[m-pip-back]){display:none}
m-pip[m-size="tiny"] [m-pip-middle] [m-pip-play]{width:36px;height:36px}
m-pip[m-tucked] [m-pip-controls]{display:none}
m-pip [m-pip-tab]{position:absolute;top:0;bottom:0;width:${PIP.tuckedStrip}px;display:none;align-items:center;justify-content:center;background:rgba(28,28,30,.82)}
m-pip[m-tucked="left"] [m-pip-tab]{right:0;display:flex}
m-pip[m-tucked="right"] [m-pip-tab]{left:0;display:flex}
m-pip[m-tucked="right"] [m-pip-tab] svg{transform:scaleX(-1)}
@keyframes m-pip-in{from{opacity:0;scale:.92}to{opacity:1;scale:1}}
@keyframes m-pip-out{from{opacity:1;scale:1}to{opacity:0;scale:.92}}
@media (prefers-reduced-motion:reduce){m-pip{animation-name:m-pip-fade}m-pip[m-closing]{animation:none;opacity:0}m-pip button{transition:none}}
@keyframes m-pip-fade{from{opacity:0}to{opacity:1}}
/* In the theme's look (ui/own-tokens.ts): its corners and edge, its buttons, its accent on the scrubber (the dark
   one: it lies on the video). The film stays as it is. */
m-pip[m-own]{border-radius:min(var(--own-r),24px);font-family:var(--own-font,system-ui),system-ui,sans-serif}
m-pip[m-own]::after{border:var(--own-edge);box-shadow:none}
m-pip[m-own] :is([m-pip-glass],[m-pip-skip],[m-pip-mute],[m-pip-rate]){-apple-visual-effect:none;-webkit-backdrop-filter:none;backdrop-filter:none;background:var(--own-button);color:var(--own-on-button);border:var(--own-button-edge);border-radius:var(--own-button-r)}
m-pip[m-own] [m-pip-play][m-pip-play]{background:var(--own-main);color:var(--own-on-main)}
m-pip[m-own] [m-pip-scrub]{color-scheme:dark}
m-pip[m-own] [m-pip-scrub] i{border-radius:min(var(--own-button-r),4px)}
m-pip[m-own] [m-pip-scrub] i b{border-radius:0;background:var(--own-key)}
m-pip[m-own] [m-pip-tab]{background:var(--own-paper);color:var(--own-ink)}
m-pip[m-own=raised]::after{border:0;box-shadow:inset 1px 1px var(--own-hi),inset -1px -1px #000,inset -2px -2px var(--own-lo)}
m-pip[m-own=raised] :is([m-pip-glass],[m-pip-skip],[m-pip-mute],[m-pip-rate]){box-shadow:inset 1px 1px var(--own-hi),inset -1px -1px #000,inset -2px -2px var(--own-lo)}
m-pip[m-own=raised] button[m-hover]{transform:none}
m-pip[m-own=raised] button:active{transform:none;box-shadow:inset 1px 1px #000,inset -1px -1px var(--own-hi),inset 2px 2px var(--own-lo)}
`;

// SF-like glyphs, drawn here (no icon font): play, pause, 10 s back and on, close, back to the tab, speaker, chevron.
const ICON: Record<string, string> = {
  play: '<path d="M5 3.2v9.6c0 .6.6.9 1.1.6l7.6-4.8c.5-.3.5-.9 0-1.2L6.1 2.6C5.6 2.3 5 2.6 5 3.2z"/>',
  pause: '<path d="M4 3h2.6v10H4zM9.4 3H12v10H9.4z"/>',
  back10: '<path d="M8 2.5V1L5 3.5 8 6V4.5a4.5 4.5 0 1 1-4.5 4.5H2A6 6 0 1 0 8 2.5z"/><text x="8" y="11.2" font-size="5.2" text-anchor="middle" font-family="-apple-system,system-ui" font-weight="700">10</text>',
  fwd10: '<path d="M8 2.5V1l3 2.5L8 6V4.5A4.5 4.5 0 1 0 12.5 9H14a6 6 0 1 1-6-6.5z"/><text x="8" y="11.2" font-size="5.2" text-anchor="middle" font-family="-apple-system,system-ui" font-weight="700">10</text>',
  minimize: '<rect x="2.5" y="7.2" width="11" height="1.6" rx=".8"/>',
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

export function createPip({ doc, perform, screens, moveTo, shown = () => {}, place: kept = () => null, keep = () => {}, now = () => performance.now(), raf = (fn) => requestAnimationFrame(fn), caf = (id) => cancelAnimationFrame(id as number), reducedMotion = () => !!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches }: Env) {
  const win = doc.defaultView as (Window & typeof globalThis);
  let el: HTMLElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let view: PipView | null = null;
  let box: Box = { left: 0, top: 0, width: 0, height: 0 };
  let rest: Rest = { corner: 'br', tucked: null };
  let width: number | null = null; // the person's own width, kept while the page lives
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

  // The theme's look (null: its own, above), kept for each one opened.
  let look: OwnLook | null = null;
  let dressed: string[] = [];
  function dress(e: HTMLElement) {
    for (const name of dressed) e.style.removeProperty(name);
    const vars = look ? ownVars(look) : {};
    dressed = Object.keys(vars);
    for (const name of dressed) e.style.setProperty(name, vars[name]);
    e.style.colorScheme = look ? look.mode ?? 'light dark' : '';
    if (look) e.setAttribute('m-own', look.light.hi ? 'raised' : ''); else e.removeAttribute('m-own');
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
        <div m-pip-top><button m-pip-back m-pip-glass title="Back to Tab">${svg('tab')}<span>Back to Tab</span></button><button m-pip-minimize m-pip-glass title="Minimize" aria-label="Minimize">${svg('minimize')}</button><button m-pip-close m-pip-glass title="Close">${svg('close')}</button></div>
        <div m-pip-middle><button m-pip-skip="-10" title="Back 10 seconds">${svg('back10')}</button><button m-pip-play m-pip-glass title="Play">${svg('play')}</button><button m-pip-skip="10" title="Forward 10 seconds">${svg('fwd10')}</button></div>
        <div m-pip-bottom><span m-pip-time>0:00</span><div m-pip-scrub title="Seek"><i><b></b></i></div><button m-pip-rate title="Playback Speed">1×</button><button m-pip-mute title="Mute">${svg('sound')}</button></div>
      </div>`;
    dress(e);
    canvas = e.querySelector('canvas');
    ctx = canvas?.getContext('2d', { alpha: false }) ?? null;
    listen(e);
    doc.body.appendChild(e);
    return e;
  }

  // ---- placing ----------------------------------------------------------------------------------------------------

  /** The display a box is on: the one its middle is in, else the nearest. */
  const areaOf = (b: Box): Box | null => screenOf(screens(), b);

  function place(b: Box) {
    box = b;
    if (el) el.setAttribute('m-size', sizeClass(b.width));
    moveTo(b);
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
  function sizeNow(a: Box): { width: number, height: number } {
    return sizeAt(clampWidth(a, aspect, width ?? defaultWidth(a, aspect)), aspect);
  }
  function restBox(a: Box | null = areaOf(box)): Box | null {
    if (!a) return null;
    const s = sizeNow(a);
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
  /** Its place kept for the next one (where it rests now, on the display it rests on). */
  function remember(a: Box | null) {
    if (a) keep(placeOf(a, rest, width));
  }
  /** To its rest, on the spring from where it is at `velocity`; at once with Reduce Motion. */
  function settle(velocity: Point = { x: 0, y: 0 }, a: Box | null = areaOf(box)) {
    stopMotion();
    const to = restBox(a);
    if (!to || !el) return;
    if (rest.tucked) el.setAttribute('m-tucked', rest.tucked); else el.removeAttribute('m-tucked');
    if (reducedMotion() || box.width === 0) { place(to); saySize(); return; }
    const g = glide(box, to, velocity);
    const start = now();
    const step = () => {
      const { box: b, done } = g.at((now() - start) / 1000);
      place(b);
      if (done) { motion = null; saySize(); return; }
      motion = raf(step);
    };
    motion = raf(step);
  }

  // ---- the pointer ------------------------------------------------------------------------------------------------

  let drag: null | { id: number, from: Point, start: Box, moved: boolean } = null;
  const velocity = createVelocity();
  let pinchStart: null | { start: Box, anchor: Point } = null;
  let wheel: null | { start: Box, dx: number, dy: number } = null;
  let wheelLifted = false;
  let dragged = false;
  let scrubbing: { left: number, width: number, time: number } | null = null;
  // The app reports the press, its moves and the release even outside the panel.
  // Preview locally during the drag and seek only once, on release.
  function scrub(x: number, ended: boolean) {
    const d = view?.duration;
    if (!scrubbing) return;
    if (d && Number.isFinite(d)) {
      const t = d * Math.max(0, Math.min(1, (x - scrubbing.left) / scrubbing.width));
      scrubbing.time = t;
      if (ended) {
        perform('pip.seek', { arg: t });
        timeAt = { time: t, at: now() };
      }
    }
    if (ended) { scrubbing = null; el?.removeAttribute('m-scrubbing'); }
    drawTime();
  }

  function buttonOf(t: EventTarget | null): HTMLElement | null {
    const b = (t as Element | null)?.closest?.('button, [m-pip-scrub]');
    return b && el?.contains(b) ? b as HTMLElement : null;
  }

  // (A press anywhere on it may be a drag, its buttons too: past 3 pt it's a drag, and the button's click is never
  // made; on the scrubber it's the scrubber's. A press that stays put is the button's click. The app says the drag
  // (`pipDrag`: the pointer's place on screen, and on the panel), never the page's pointer events: the panel moves
  // under the pointer, and WebKit's screen coordinates aren't the window server's.)
  /** The person's press on it, its moves and its release, as the app says them. */
  function dragAt(phase: 'began' | 'moved' | 'ended', at: Point, local?: Point | null) {
    if (!el || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return;
    if (phase === 'began') {
      const target = local ? doc.elementFromPoint(local.x, local.y) : null;
      const track = target?.closest?.('[m-pip-scrub]');
      if (local && track && !rest.tucked && view?.duration) {
        drag = null;
        dragged = true;
        const { left, width } = track.getBoundingClientRect();
        scrubbing = { left, width: Math.max(1, width), time: 0 };
        el.setAttribute('m-scrubbing', '');
        scrub(local.x, false);
        return;
      }
      stopMotion();
      dragged = false;
      drag = { id: 0, from: { ...at }, start: { ...box }, moved: false };
      velocity.reset();
      velocity.add(now(), at.x, at.y);
      return;
    }
    if (scrubbing) { scrub(local?.x ?? at.x - box.left, phase === 'ended'); return; }
    if (!drag) return;
    if (phase === 'moved') {
      const dx = at.x - drag.from.x, dy = at.y - drag.from.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      if (!drag.moved) {
        drag.moved = true;
        dragged = true;
        el.setAttribute('m-dragging', '');
        el.removeAttribute('m-tucked');
      }
      velocity.add(now(), at.x, at.y);
      if (!reducedMotion()) el.style.setProperty('--pip-tilt', Math.max(-2, Math.min(2, dx / 55)) + 'deg');
      place({ ...drag.start, left: drag.start.left + dx, top: drag.start.top + dy });
      return;
    }
    const d = drag;
    drag = null;
    el.removeAttribute('m-dragging');
    el.style.removeProperty('--pip-tilt');
    if (!d.moved) {
      // A click on a tucked one brings it out to its side's corner.
      if (rest.tucked) { rest = { corner: rest.corner, tucked: null }; settle(); remember(areaOf(box)); }
      return;
    }
    const a = areaOf(box);
    if (!a) return;
    // (Let go still or slowly: where it's left; thrown: to a corner, carrying its speed.)
    const v = velocity.get(now());
    rest = restAfterDrag(a, box, { x: box.left, y: box.top }, v);
    settle(rest.at ? { x: 0, y: 0 } : v, a);
    remember(a);
  }

  function listen(e: HTMLElement) {
    e.addEventListener('dblclick', (ev) => { if (!buttonOf(ev.target) && !rest.tucked) perform('pip.back'); });

    // Its buttons.
    e.addEventListener('click', (ev) => {
      // (The click that ends a drag: no button's.)
      if (dragged) { dragged = false; return; }
      const b = buttonOf(ev.target);
      if (!b || rest.tucked) return;
      ev.stopPropagation();
      if (b.hasAttribute('m-pip-back')) perform('pip.back');
      else if (b.hasAttribute('m-pip-minimize')) {
        const area = areaOf(box);
        if (!area) return;
        const corner = cornerOf(area, box);
        rest = { corner, tucked: corner.endsWith('l') ? 'left' : 'right' };
        settle({ x: 0, y: 0 }, area);
      }
      else if (b.hasAttribute('m-pip-close')) close(true);
      else if (b.hasAttribute('m-pip-play')) { perform('pip.toggle'); if (view) show({ ...view, playing: !(view.playing && !view.ended) }); }
      else if (b.hasAttribute('m-pip-skip')) perform('pip.skip', { arg: Number(b.getAttribute('m-pip-skip')) || 0 });
      else if (b.hasAttribute('m-pip-rate')) {
        const rate = [.5, .75, 1, 1.25, 1.5, 1.75, 2].find(r => r > (view?.rate ?? 1)) ?? .5;
        perform('pip.rate', { arg: rate });
      }
      else if (b.hasAttribute('m-pip-mute')) { perform('pip.mute'); if (view) show({ ...view, muted: !view.muted }); }
      else if (b.hasAttribute('m-pip-scrub')) seekAt(ev.clientX, b);
    });

    // Two fingers on it: moved as a drag (the trackpad's own phases, the app's `wheelPhase`, say when they lift).
    e.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      if (ev.ctrlKey) {
        // (⌃ with two fingers, or a pinch as Chromium's wheel says it: the scale in deltaY.)
        const a = areaOf(box);
        if (!a) return;
        stopMotion();
        const scale = Math.exp(-ev.deltaY / 100);
        place(pinched(a, aspect, box, pinchAnchor(box, rest, { x: box.left + ev.clientX, y: box.top + ev.clientY }), scale));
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
  }

  // The fingers' lift, when the app's phase never says it (a mouse's wheel, a phase lost): the wheel quiet for
  // WHEEL_QUIET_FRAMES of the display's frames.
  let quietFrames = 0;
  let quietWatch: unknown = null;
  function watchWheel() {
    quietFrames = 0;
    if (quietWatch != null) return;
    const step = () => {
      quietWatch = null;
      if (!wheel) return;
      if (++quietFrames >= WHEEL_QUIET_FRAMES) { wheelEnded(); return; }
      quietWatch = raf(step);
    };
    quietWatch = raf(step);
  }
  /** The trackpad's phase over it (the app's `wheelPhase`). */
  function wheelPhase(phase: unknown) {
    if (phase === 'began' || phase === 'mayBegin' || phase === 'momentumEnd') wheelLifted = false;
    if (!wheel || (phase !== 'ended' && phase !== 'cancelled')) return;
    wheelLifted = true;
    wheelEnded();
  }

  // The fingers lifted (or the wheel went quiet): it stays where they left it (kept inside its display, or tucked past
  // a side edge); the momentum after them moves nothing.
  function wheelEnded() {
    if (!wheel) return;
    wheel = null;
    velocity.reset();
    const a = areaOf(box);
    if (!a) return;
    rest = restAt(a, box, { x: box.left, y: box.top });
    settle({ x: 0, y: 0 }, a);
    remember(a);
  }

  /**
   * The trackpad's pinch on it (the app's magnify, `pipPinch`): `scale` since it began (1 at its start), about the
   * fingers (`at`: on screen; none: its middle).
   */
  function pinch(phase: 'began' | 'changed' | 'ended', scale: number, at?: Point | null) {
    if (!el || rest.tucked) return;
    if (phase === 'began' || !pinchStart) {
      stopMotion();
      pinchStart = { start: { ...box }, anchor: pinchAnchor(box, rest, at) };
      el.setAttribute('m-dragging', '');
    }
    const a = areaOf(pinchStart.start);
    if (a && Number.isFinite(scale) && scale > 0) place(pinched(a, aspect, pinchStart.start, pinchStart.anchor, scale));
    if (phase !== 'ended') return;
    pinchStart = null;
    el.removeAttribute('m-dragging');
    width = box.width;
    pinchEnded();
  }

  // A pinch over: in its corner still (it grew out of it), or where it is now, kept inside its display (never tucked
  // by a pinch); the size kept.
  function pinchEnded() {
    const a = areaOf(box);
    if (!a) return;
    if (rest.at || rest.tucked) {
      const p = inside(a, box, { x: box.left, y: box.top });
      rest = { corner: cornerOf(a, box), tucked: null, at: { x: p.x - a.left, y: p.y - a.top } };
    }
    settle({ x: 0, y: 0 }, a);
    remember(a);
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

  // The pointer over it while it isn't key (it never is): where it is, said by the app (`pipHover`), marked `m-hover`
  // (ui/hover-marks.ts).
  const hover = hoverMarks(doc);
  const hoverAt = (x: unknown, y: unknown) => hover.at(x, y);

  // ---- what it shows ----------------------------------------------------------------------------------------------

  let ticking: unknown = null;
  function drawTime() {
    if (!el || !view) return;
    const t = view.playing && !view.ended ? timeAt.time + (now() - timeAt.at) * (view.rate ?? 1) / 1000 : timeAt.time;
    const d = view.duration ?? null;
    const shownTime = scrubbing?.time ?? (d ? Math.min(d, t) : t);
    const time = el.querySelector('[m-pip-time]');
    if (time) time.textContent = d ? `${clock(shownTime)} / ${clock(d)}` : clock(shownTime);
    el.style.setProperty('--m-pip-progress', d ? `${(shownTime / d) * 100}%` : '0%');
  }
  // (The time moves on each second while it plays: a second's timer, only then.)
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
    e.querySelector('[m-pip-back]')?.setAttribute('title', `Back to ${next.title || next.host || 'the tab'}`);
    const label = e.querySelector('[m-pip-back] span');
    if (label) label.textContent = next.title || next.host || 'Back to Tab';
    const speed = e.querySelector('[m-pip-rate]');
    if (speed) {
      speed.textContent = (next.rate ?? 1) + '×';
      speed.setAttribute('aria-label', 'Playback speed ' + speed.textContent);
    }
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
      // (It opens where the last one rested, on that display if it's still there, at its width; none kept: the bottom
      // right corner of the first display the app names, the one Margin's window is on.)
      const last = kept();
      const a = placeArea(screens(), last);
      if (a) {
        rest = last ? { corner: last.corner, tucked: null, at: last.at } : { corner: rest.corner, tucked: null };
        if (last && width == null && last.width != null) width = clampWidth(a, aspect, last.width);
        const s = sizeNow(a);
        const p = restPoint(a, s, rest);
        place({ left: p.x, top: p.y, ...s });
        shown(true);
      }
      saySize();
    } else if (aspectChanged && !drag && !pinchStart && !wheel) {
      settle();
    }
    if (!was || was.id !== next.id) { needKey = true; }
    // Paused (or ended): the frames stop, so the decoder's last one is let out (WebKit's holds a frame until the next
    // comes); a flushed decoder takes a key frame next, asked for as it plays again.
    if (was?.playing && !next.playing) flushDecoder();
    if (!was?.playing && next.playing && needKey) askKey();
  }

  /** Gone: faded out, then the panel taken away (`ask`: the person's close, told to the core). */
  function close(ask: boolean) {
    if (ask) perform('pip.close');
    hover.at();
    stopMotion();
    view = null;
    drag = null; scrubbing = null; pinchStart = null; wheel = null;
    resetDecoder();
    if (ticking != null) { win.clearTimeout(ticking as number); ticking = null; }
    if (!el) return;
    const e = el;
    el = null;
    canvas = null; ctx = null;
    sizeSaid = '';
    e.setAttribute('m-closing', '');
    const gone = () => { e.remove(); closing = null; if (!el) shown(false); };
    if (reducedMotion()) return gone();
    let done = false;
    const once = () => { if (done) return; done = true; gone(); };
    e.addEventListener('animationend', once, { once: true });
    // (An animation that never runs, its element hidden: its end never comes. Its length then, never a guess at more.)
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

  /** The displays changed (one added or gone, the Dock moved): at rest on its display again, its size within bounds. */
  function screensChanged() {
    if (!el || drag || pinchStart || wheel) return;
    const a = areaOf(box) ?? screens()[0] ?? null;
    if (!a) return;
    if (width != null) width = keepWithin(a, aspect, width);
    stopMotion();
    const to = restBox(a);
    if (to) { place(to); saySize(); }
  }

  return {
    show,
    frame,
    /** What it's drawn in: the theme's look, or null for its own. */
    look(to: OwnLook | null) { look = to; if (el) dress(el); },
    drag: dragAt,
    pinch,
    wheelPhase,
    hoverAt,
    screensChanged,
    get shown() { return !!view; },
    /** For the tests. */
    state: () => ({ view, box: { ...box }, rest: { ...rest }, width, decoding, needKey }),
  };
}
