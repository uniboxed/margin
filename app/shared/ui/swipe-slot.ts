// The part of a theme's sidebar a space swipe moves (`m-swipe="spaces"`), measured: its moving parts, each one's place
// in it, how far past its edges its slide shows, and how far away the space beside it lies. One rule for the swipe
// (behaviors/swipe.ts) and for the next space drawn in its own theme (next-space.ts), so both slides are one.

// The least room between a space's moving parts and its neighbour's beside them (px; Arcadia's own: its sidebar's
// padding, 8 px each side).
const SWIPE_GAP = 16;
// ---- the next space's own theme coming in with it (next-space.ts) ----
/** All of it in by this much of the slide. */
export const FADE_FULL = 0.65;
export const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** How much of it shows with its space `q` of the way in (0 to 1): from nothing, all of it at FADE_FULL. */
export const fadeAt = (q: number) => smooth(q / FADE_FULL);
/** A click's or a key's slide: it comes in over this long instead. */
export const FADE_MS = 180;
/** As good as all in, for what would be seen in it: this much of the way (of FADE_FULL, or of FADE_MS): nine tenths shown. */
export const FADE_NEARLY = 0.8;

// ---- it coming over as a sheet, the whole window's width (next-space.ts) ----
/** The space it brings is asked of the app this much of the way in: what's left to cover then is a strip at the edge, and
 *  the app's own change of windows is hardly ever seen, under it by the time it comes. */
export const SHEET_ASK = 0.93;
/** Its spring (s): Arc's own for its pages (0.4), a little quicker: the whole window goes by, not a sidebar's list. */
const SHEET_RESPONSE = 0.36;
/** A click's or a key's first speed (ways a second): under way in its first frame. */
export const SHEET_START = 5;
const SHEET_REST = 0.003;

/**
 * A sheet's settle from `from` to `to` (parts of its way), at `velocity` (parts a second): how long, and its curve
 * (0 to 1 at even times). A critically damped spring to within SHEET_REST of its end, what's left of the way laid over
 * it so that it ends in its place: a list's spring stops half a pixel short, the window's width that's four, a jump.
 */
export function sheetCurve(from: number, velocity: number, to: number): { duration: number, points: number[] } | null {
  const way = to - from;
  if (Math.abs(way) < 0.0005) return null;
  const w = (2 * Math.PI) / SHEET_RESPONSE, v = Math.max(0, Math.min(w, velocity / way));
  const left = (t: number) => (1 + (w - v) * t) * Math.exp(-w * t);
  let t = 0;
  while (left(t) > SHEET_REST && t < 1) t += 1 / 240;
  const n = Math.max(1, Math.round(t * 240)), rest = left(n / 240);
  const points = Array.from({ length: n + 1 }, (_, i) => Math.round(Math.min(1, 1 - left(i / 240) + rest * smooth(i / n)) * 10000) / 10000);
  points[0] = 0;
  points[n] = 1;
  return { duration: Math.round((n / 240) * 1000), points };
}

export type SwipeSlot = {
  el: HTMLElement,
  /** Where its parts slide and are cut, the space beside them placed: `el`, or the `data-swipe-box` in it that holds them all
   *  (a theme's rail beside the list, which nothing slides over). */
  box: HTMLElement,
  /** Its moving parts: `data-swipe-pane`, else `.space-pane` or `.swipes` (a theme may move two). */
  panes: HTMLElement[],
  /** Each one's place in `box`, at rest. */
  bases: { left: number, top: number, width: number, height: number }[],
  /** How far past `box`'s left and right edges its slide shows (`--m-swipe-bleed`); null: nothing past them. */
  bleed: { left: number, right: number } | null,
  /** A neighbour's distance: a whole slot (the part and how far its slide shows past it). */
  width: number,
  /** Its own style as it was, put back by `closeSlot`. */
  position: string, overflow: string, clip: string,
};

export function panesOf(root: ShadowRoot | HTMLElement) {
  const explicit = root.querySelectorAll<HTMLElement>('[data-swipe-pane]');
  return [...(explicit.length ? explicit : root.querySelectorAll<HTMLElement>('.space-pane, .swipes'))];
}

// (`--m-swipe-bleed: <left> <right>`, in px; one value both.)
function bleedOf(el: HTMLElement) {
  const [l, r = l] = getComputedStyle(el).getPropertyValue('--m-swipe-bleed').trim().split(/\s+/).map((v) => (/^-?[\d.]+(px)?$/.test(v) ? Math.max(0, parseFloat(v)) : 0));
  return l || r ? { left: l ?? 0, right: r ?? 0 } : null;
}

/** The slot measured and cut at its edges for a slide (`closeSlot` puts it back). */
export function openSlot(el: HTMLElement): SwipeSlot {
  const panes = panesOf(el);
  const inner = el.querySelector<HTMLElement>('[data-swipe-box]');
  const box = inner && panes.length && panes.every((p) => inner !== p && inner.contains(p)) ? inner : el;
  // The copies are placed in the swiping part itself, which clips them until they slide in: it's made their
  // containing block for the swipe (a positioned element), and each moving part's place in it is read at rest.
  const position = box.style.position;
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  const er = box.getBoundingClientRect();
  const bases = panes.map((p) => {
    const r = p.getBoundingClientRect();
    return { left: r.left - er.left - box.clientLeft + box.scrollLeft, top: r.top - er.top - box.clientTop + box.scrollTop, width: p.offsetWidth, height: p.offsetHeight };
  });
  // A neighbour one whole slot away (the part and how far its slide shows past it), each space as its own page: as
  // much room between it and this space as this space has to the slot's edges, never less than SWIPE_GAP (moving
  // parts as wide as the part, or wider: their shadows).
  const bleed = bleedOf(box);
  const span = bases.length ? Math.max(...bases.map((b) => b.left + b.width)) - Math.min(...bases.map((b) => b.left)) : 0;
  const width = Math.max(er.width + (bleed?.left ?? 0) + (bleed?.right ?? 0), span ? span + SWIPE_GAP : 0) || 1;
  const slot = { el, box, panes, bases, bleed, width, position, overflow: box.style.overflow, clip: box.style.clipPath };
  // The neighbours sit outside it until they slide in: cut at its edges, or as far past them as the theme says
  // (`--m-swipe-bleed`: a sidebar drawn straight on the window's ground, its slot reaching the window's edge and the
  // page card, the rows otherwise cut short of them, an empty strip each side).
  if (bleed) box.style.clipPath = `inset(0px ${-bleed.right}px 0px ${-bleed.left}px)`;
  else box.style.overflow = 'clip';
  return slot;
}

export function closeSlot({ box, position, overflow, clip }: SwipeSlot) {
  box.style.overflow = overflow;
  box.style.clipPath = clip;
  box.style.position = position;
}
