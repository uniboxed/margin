// Picture in picture's geometry and motion (docs/PICTURE-IN-PICTURE.md): where the floating video rests (where the
// person left it, a corner of its display's visible frame a throw sent it to, or tucked at its left or right edge),
// how big a pinch may make it and about which point, its size class, the place kept for the next one, and the spring
// that carries it there. Its `area` is a display's visible frame (points, from the top
// left of the main display: below the menu bar, clear of the Dock). Pure: no DOM, no clock of its own (the caller
// steps it each frame), so the unit tests run it as its page does (tests/pip.test.ts).
//
// Numbers: Arc 1.174.3's where they could be read (its last size, 442×249 at a corner; its springs' presets), Margin's
// own choices otherwise; nothing of Arc's goes into Margin but numbers. The doc's "Arc's picture in picture" says which.

export type Box = { left: number, top: number, width: number, height: number };
export type Point = { x: number, y: number };
export type Corner = 'tl' | 'tr' | 'bl' | 'br';
/**
 * Where it rests: where the person left it (`at`: its top left from the top left of its display's visible frame, kept
 * inside that frame), else a corner; or tucked at the left or right edge (only a strip of it showing), at a corner's
 * height.
 */
export type Rest = { corner: Corner, tucked: null | 'left' | 'right', at?: Point | null };

export const PIP = Object.freeze({
  /** Its distance from the display's edges at rest (Arc's: 10, measured on screen 2026-12-05). */
  inset: 10,
  /** Its default width as a share of its display's width (Arc's: 442 on a 1512-wide display), and its bounds. */
  defaultShare: 0.3,
  defaultMin: 320,
  defaultMax: 640,
  /** Its least and largest width (a pinch stops there): at least 200, as large as 90% of the display's visible frame
   * (its height within 90% of the frame's height): Arc's goes up to its `large` size class and past it. */
  minWidth: 200,
  maxShare: 0.9,
  /** Its corners' radius (Arc's: about 10 on screen). */
  radius: 10,
  /** What shows of it when tucked. */
  tuckedStrip: 28,
  /** A throw's end: where it would coast to (its velocity, px/s, times this, s), as a flick on a trackpad does. */
  project: 0.2,
  /** Tucked when its middle would end past the edge of the display by this share of its width. */
  tuckShare: 0.25,
  /** A drag let go faster than this (points a second) is a throw: it glides to the corner it's thrown to (Arc's, its
   * throw measured at about 2,500); slower, it stays where it's left. Two fingers never throw it: it stays where they
   * leave it (Tirth, 2026-12-05). Margin's own number. */
  throwSpeed: 500,
  /** The glide to rest: a spring, `response` s (its period undamped) and `damping` ratio (1: no overshoot). Arc's
   * picture in picture's own, fitted to its window's frames on screen (2026-12-05: a throw to a corner, 0.007 RMS of
   * the way): 0.42 s, 0.92, carrying the throw's speed; at rest about 0.42 s after the release. */
  response: 0.42,
  damping: 0.92,
  /** A pinch's or a resize's settle (no velocity of its own): Arc's `firm`. */
  resizeResponse: 0.25,
  resizeDamping: 0.9,
  /** The aspect when the video hasn't said its own. */
  aspect: 16 / 9,
});

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Its least and largest width in a display, for a video of this aspect (width / height). */
export function widthBounds(area: Box, aspect: number): { min: number, max: number } {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : PIP.aspect;
  const max = Math.max(PIP.minWidth, Math.min(area.width * PIP.maxShare, area.height * PIP.maxShare * a));
  return { min: Math.min(PIP.minWidth, max), max };
}

/** A width within its bounds. */
export function clampWidth(area: Box, aspect: number, width: number): number {
  const { min, max } = widthBounds(area, aspect);
  return Math.round(clamp(width, min, max));
}

/** Its size at a width (the video's aspect). */
export function sizeAt(width: number, aspect: number): { width: number, height: number } {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : PIP.aspect;
  return { width: Math.round(width), height: Math.round(width / a) };
}

/** The width it opens at in a display (no width of the person's own yet). */
export function defaultWidth(area: Box, aspect: number): number {
  return clampWidth(area, aspect, clamp(area.width * PIP.defaultShare, PIP.defaultMin, PIP.defaultMax));
}

/** A top left that keeps a box of that size inside the area (its top left edges first when it's larger). */
export function inside(area: Box, size: { width: number, height: number }, at: Point): Point {
  return {
    x: Math.max(area.left, Math.min(at.x, area.left + area.width - size.width)),
    y: Math.max(area.top, Math.min(at.y, area.top + area.height - size.height)),
  };
}

/** Where its top left corner rests, at that size. */
export function restPoint(area: Box, size: { width: number, height: number }, rest: Rest): Point {
  const right = rest.corner === 'tr' || rest.corner === 'br';
  const bottom = rest.corner === 'bl' || rest.corner === 'br';
  const y = bottom ? area.top + area.height - PIP.inset - size.height : area.top + PIP.inset;
  if (rest.tucked === 'left') return { x: area.left - size.width + PIP.tuckedStrip, y };
  if (rest.tucked === 'right') return { x: area.left + area.width - PIP.tuckedStrip, y };
  if (rest.at && Number.isFinite(rest.at.x) && Number.isFinite(rest.at.y)) return inside(area, size, { x: area.left + rest.at.x, y: area.top + rest.at.y });
  const x = right ? area.left + area.width - PIP.inset - size.width : area.left + PIP.inset;
  return { x, y };
}

/** The corner whose quarter of the area a box's middle is in. */
export function cornerOf(area: Box, b: Box): Corner {
  const bottom = b.top + b.height / 2 > area.top + area.height / 2;
  const right = b.left + b.width / 2 > area.left + area.width / 2;
  return bottom ? (right ? 'br' : 'bl') : (right ? 'tr' : 'tl');
}

/**
 * Where it rests when it's left at a place (`at`, its top left), not thrown: there (to the point), kept inside the area
 * (where it's left, Arc's free place: its `WindowPosition.absolute`). More than `PIP.tuckShare` of its width past the left or
 * right edge: tucked at that edge.
 */
export function restAt(area: Box, size: { width: number, height: number }, at: Point): Rest {
  const box = { left: at.x, top: at.y, ...size };
  const past = size.width * PIP.tuckShare;
  const corner = cornerOf(area, box);
  const bottom = corner === 'bl' || corner === 'br';
  if (at.x < area.left - past) return { corner: bottom ? 'bl' : 'tl', tucked: 'left' };
  if (at.x + size.width > area.left + area.width + past) return { corner: bottom ? 'br' : 'tr', tucked: 'right' };
  const p = inside(area, size, { x: Math.round(at.x), y: Math.round(at.y) });
  return { corner, tucked: null, at: { x: p.x - area.left, y: p.y - area.top } };
}

/** A drag let go at `at` (its top left) moving at `velocity` (points a second): thrown (`restFor`), or left (`restAt`). */
export function restAfterDrag(area: Box, size: { width: number, height: number }, at: Point, velocity: Point): Rest {
  return Math.hypot(velocity.x, velocity.y) >= PIP.throwSpeed ? restFor(area, size, at, velocity) : restAt(area, size, at);
}

/**
 * The point a pinch resizes it about: resting in a corner (not where it was left, not tucked), that corner of it, so
 * it grows out of its corner and stays there; else the fingers (none: its middle).
 */
export function pinchAnchor(box: Box, rest: Rest, fingers?: Point | null): Point {
  if (!rest.at && !rest.tucked) {
    const right = rest.corner === 'tr' || rest.corner === 'br';
    const bottom = rest.corner === 'bl' || rest.corner === 'br';
    return { x: right ? box.left + box.width : box.left, y: bottom ? box.top + box.height : box.top };
  }
  return fingers && Number.isFinite(fingers.x) && Number.isFinite(fingers.y) ? fingers : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Its place kept for the next picture in picture (Arc keeps its own: `LastPiPPosition`): the display it was on (its
 * visible frame), where on it (a corner, or where it was left: never tucked), and the person's own width (null: the
 * display's default).
 */
export type Place = { area: Box, corner: Corner, at: Point | null, width: number | null };

export function placeOf(area: Box, rest: Rest, width: number | null): Place {
  return { area: { ...area }, corner: rest.corner, at: rest.tucked || !rest.at ? null : { ...rest.at }, width };
}

/** A kept place read back (anything unsound: none). */
export function placeFrom(v: unknown): Place | null {
  const o = v as any;
  if (!o || typeof o !== 'object') return null;
  const area = screensFrom([o.area])[0];
  const corner = ['tl', 'tr', 'bl', 'br'].includes(o.corner) ? o.corner as Corner : null;
  if (!area || !corner) return null;
  const at = o.at && Number.isFinite(o.at.x) && Number.isFinite(o.at.y) ? { x: o.at.x, y: o.at.y } : null;
  const width = typeof o.width === 'number' && Number.isFinite(o.width) && o.width > 0 ? o.width : null;
  return { area, corner, at, width };
}

/** The display a kept place opens on: the one with that visible frame, else the first (Margin's window's). */
export function placeArea(screens: readonly Box[], place: Place | null): Box | null {
  const same = (s: Box) => place && Math.abs(s.left - place.area.left) < 1 && Math.abs(s.top - place.area.top) < 1
    && Math.abs(s.width - place.area.width) < 1 && Math.abs(s.height - place.area.height) < 1;
  return screens.find(same) ?? screens[0] ?? null;
}

/**
 * Where a throw comes to rest: from where it's let go (`at`, its top left) at `velocity` (px/s), its middle coasts
 * on (`PIP.project` s of it); the corner nearest where it would end. More than `PIP.tuckShare` of its width past the
 * left or right edge there: tucked at that edge (at the nearer of the top and bottom corners' heights). A tucked one
 * thrown back in comes out to the corner it's thrown to.
 */
export function restFor(area: Box, size: { width: number, height: number }, at: Point, velocity: Point): Rest {
  const end = { x: at.x + size.width / 2 + velocity.x * PIP.project, y: at.y + size.height / 2 + velocity.y * PIP.project };
  const midX = area.left + area.width / 2, midY = area.top + area.height / 2;
  const bottom = end.y > midY;
  const corner: Corner = bottom ? (end.x > midX ? 'br' : 'bl') : (end.x > midX ? 'tr' : 'tl');
  const past = size.width * PIP.tuckShare;
  if (end.x - size.width / 2 < area.left - past) return { corner: bottom ? 'bl' : 'tl', tucked: 'left' };
  if (end.x + size.width / 2 > area.left + area.width + past) return { corner: bottom ? 'br' : 'tr', tucked: 'right' };
  return { corner, tucked: null };
}

/** Its width kept within bounds on a display that changed (another resolution, the Dock moved). */
export function keepWithin(area: Box, aspect: number, width: number): number {
  return clampWidth(area, aspect, width);
}

/**
 * A pinch's new box: scaled by `scale` about `anchor` (`pinchAnchor`: its corner, or the fingers, in the same
 * coordinates) from the box it started at, its width kept within bounds (the anchor stays put as far as the bounds
 * allow).
 */
export function pinched(area: Box, aspect: number, start: Box, anchor: Point, scale: number): Box {
  const width = clampWidth(area, aspect, start.width * (Number.isFinite(scale) && scale > 0 ? scale : 1));
  const size = sizeAt(width, aspect);
  const fx = start.width > 0 ? (anchor.x - start.left) / start.width : 0.5;
  const fy = start.height > 0 ? (anchor.y - start.top) / start.height : 0.5;
  return { left: anchor.x - fx * size.width, top: anchor.y - fy * size.height, width: size.width, height: size.height };
}

// ---- the spring ---------------------------------------------------------------------------------------------------

/** One axis of a spring toward `to`, from `from` at `velocity` (units/s): its value and velocity after `t` s. */
export function springAt(from: number, to: number, velocity: number, t: number, response: number, damping: number): { value: number, velocity: number } {
  const w0 = (2 * Math.PI) / Math.max(0.01, response);
  const z = Math.max(0, damping);
  const x0 = from - to;
  if (t <= 0) return { value: from, velocity };
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z);
    const a = x0, b = (velocity + z * w0 * x0) / wd;
    const e = Math.exp(-z * w0 * t), c = Math.cos(wd * t), s = Math.sin(wd * t);
    const x = e * (a * c + b * s);
    const v = e * ((b * wd - z * w0 * a) * c - (a * wd + z * w0 * b) * s);
    return { value: to + x, velocity: v };
  }
  if (z === 1) {
    const b = velocity + w0 * x0;
    const e = Math.exp(-w0 * t);
    return { value: to + e * (x0 + b * t), velocity: e * (b - w0 * (x0 + b * t)) };
  }
  const r1 = -w0 * (z - Math.sqrt(z * z - 1)), r2 = -w0 * (z + Math.sqrt(z * z - 1));
  const c2 = (velocity - r1 * x0) / (r2 - r1), c1 = x0 - c2;
  const e1 = Math.exp(r1 * t), e2 = Math.exp(r2 * t);
  return { value: to + c1 * e1 + c2 * e2, velocity: c1 * r1 * e1 + c2 * r2 * e2 };
}

/** When a spring is at rest: within half a point of its end and moving less than 2 points a second. */
export function springSettled(value: number, to: number, velocity: number): boolean {
  return Math.abs(value - to) < 0.5 && Math.abs(velocity) < 2;
}

/**
 * A box gliding to a target box: each edge's spring from where it was and how fast it went. `at(t)` gives the box
 * `t` s after the start and whether it's at rest there (then exactly the target).
 */
export function glide(from: Box, to: Box, velocity: Point, { response = PIP.response, damping = PIP.damping, sizeResponse = PIP.resizeResponse, sizeDamping = PIP.resizeDamping } = {}) {
  return {
    to,
    at(t: number): { box: Box, done: boolean } {
      const x = springAt(from.left, to.left, velocity.x, t, response, damping);
      const y = springAt(from.top, to.top, velocity.y, t, response, damping);
      const w = springAt(from.width, to.width, 0, t, sizeResponse, sizeDamping);
      const h = springAt(from.height, to.height, 0, t, sizeResponse, sizeDamping);
      const done = springSettled(x.value, to.left, x.velocity) && springSettled(y.value, to.top, y.velocity)
        && springSettled(w.value, to.width, w.velocity) && springSettled(h.value, to.height, h.velocity);
      return done ? { box: { ...to }, done } : { box: { left: x.value, top: y.value, width: w.value, height: h.value }, done };
    },
  };
}

/** How fast the pointer went over its last moves (px/s): the moves within `windowMs` of the last one. */
export function createVelocity(windowMs = 100) {
  let samples: { t: number, x: number, y: number }[] = [];
  return {
    add(t: number, x: number, y: number) {
      samples.push({ t, x, y });
      samples = samples.filter((s) => t - s.t <= windowMs);
    },
    reset() { samples = []; },
    /** At `now` (ms): nothing moved for over `windowMs`: still. */
    get(now: number): Point {
      const live = samples.filter((s) => now - s.t <= windowMs);
      if (live.length < 2) return { x: 0, y: 0 };
      const a = live[0], b = live[live.length - 1];
      const dt = (b.t - a.t) / 1000;
      return dt > 0 ? { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt } : { x: 0, y: 0 };
    },
  };
}

/** The display a box is on: the visible frame its middle is in, else the nearest one (null: none). */
export function screenOf(screens: readonly Box[], b: Box): Box | null {
  if (!screens.length) return null;
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  const inside = screens.find((s) => x >= s.left && x < s.left + s.width && y >= s.top && y < s.top + s.height);
  if (inside) return inside;
  const away = (s: Box) => Math.hypot(Math.max(s.left - x, 0, x - (s.left + s.width)), Math.max(s.top - y, 0, y - (s.top + s.height)));
  return screens.reduce((best, s) => (away(s) < away(best) ? s : best));
}

/** Its size class at a width (Arc's four: its buttons laid out for each). */
export type SizeClass = 'tiny' | 'small' | 'normal' | 'large';
export const SIZE_CLASSES: readonly [SizeClass, number][] = [['tiny', 0], ['small', 260], ['normal', 380], ['large', 640]];
export function sizeClass(width: number): SizeClass {
  let out: SizeClass = 'tiny';
  for (const [name, from] of SIZE_CLASSES) if (width >= from) out = name;
  return out;
}

const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** A list of `[x, y, width, height]` (or boxes) as boxes, the sound ones only. */
export function screensFrom(list: unknown): Box[] {
  if (!Array.isArray(list)) return [];
  const out: Box[] = [];
  for (const s of list.slice(0, 16)) {
    const r = Array.isArray(s) ? s : [s?.x ?? s?.left, s?.y ?? s?.top, s?.width, s?.height];
    const [left, top, width, height] = r.map(finite);
    if (left == null || top == null || width == null || height == null || width < 100 || height < 100) continue;
    out.push({ left, top, width, height });
  }
  return out;
}

