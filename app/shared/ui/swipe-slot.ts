// The part of a theme's sidebar a space swipe moves (`m-swipe="spaces"`), measured: its moving parts, each one's place
// in it, how far past its edges its slide shows, and how far away the space beside it lies (behaviors/swipe.ts).

// The least room between a space's moving parts and its neighbour's beside them (px; Arcadia's own: its sidebar's
// padding, 8 px each side).
const SWIPE_GAP = 16;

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
