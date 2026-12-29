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
  /** What each one's copy lies in: `box`, or the `data-swipe-cut` around that part, whose edges cut it (a name in a display of its own,
   *  beside buttons that stay). */
  holders: HTMLElement[],
  /** Each one's place in its holder, at rest. */
  bases: { left: number, top: number, width: number, height: number }[],
  /** How far past `box`'s left and right edges its slide shows (`--m-swipe-bleed`); null: nothing past them. */
  bleed: { left: number, right: number } | null,
  /** A neighbour's distance: a whole slot (the part and how far its slide shows past it). */
  width: number,
  /** Its own style as it was, and each holder's, put back by `closeSlot`. */
  was: { el: HTMLElement, position: string, overflow: string, clip: string }[],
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
  const was: SwipeSlot['was'] = [];
  const holds = (h: HTMLElement) => {
    if (was.some((w) => w.el === h)) return;
    was.push({ el: h, position: h.style.position, overflow: h.style.overflow, clip: h.style.clipPath });
    if (getComputedStyle(h).position === 'static') h.style.position = 'relative';
  };
  holds(box);
  const holders = panes.map((p) => { const cut = p.closest<HTMLElement>('[data-swipe-cut]'); return cut && cut !== p && box.contains(cut) ? cut : box; });
  for (const h of holders) holds(h);
  const er = box.getBoundingClientRect();
  // (Its size to the fraction: a copy as wide or tall as the whole number next to it cuts its last row elsewhere, a line that moves as it lands.
  // Not from a part drawn in another scale.)
  const exact = (drawn: number, laid: number) => (Math.abs(drawn - laid) < 1 ? drawn : laid);
  const placed = panes.map((p) => { const r = p.getBoundingClientRect(); return { r, width: exact(r.width, p.offsetWidth), height: exact(r.height, p.offsetHeight) }; });
  const bases = placed.map(({ r, width, height }, i) => {
    const h = holders[i], hr = h.getBoundingClientRect();
    return { left: r.left - hr.left - h.clientLeft + h.scrollLeft, top: r.top - hr.top - h.clientTop + h.scrollTop, width, height };
  });
  // A neighbour one whole slot away (the part and how far its slide shows past it), each space as its own page: as
  // much room between it and this space as this space has to the slot's edges, never less than SWIPE_GAP (moving
  // parts as wide as the part, or wider: their shadows).
  const bleed = bleedOf(box);
  const span = placed.length ? Math.max(...placed.map((b) => b.r.left + b.width)) - Math.min(...placed.map((b) => b.r.left)) : 0;
  const width = Math.max(er.width + (bleed?.left ?? 0) + (bleed?.right ?? 0), span ? span + SWIPE_GAP : 0) || 1;
  // The neighbours sit outside it until they slide in: cut at its edges, or as far past them as the theme says
  // (`--m-swipe-bleed`: a sidebar drawn straight on the window's ground, its slot reaching the window's edge and the
  // page card, the rows otherwise cut short of them, an empty strip each side).
  if (bleed) box.style.clipPath = `inset(0px ${-bleed.right}px 0px ${-bleed.left}px)`;
  else box.style.overflow = 'clip';
  for (const h of holders) if (h !== box) h.style.overflow = 'clip';
  return { el, box, panes, holders, bases, bleed, width, was };
}

export function closeSlot({ was }: SwipeSlot) {
  for (const { el, position, overflow, clip } of was) Object.assign(el.style, { overflow, clipPath: clip, position });
}

/** What of the swiping part is the window's and stays (its top row, its favorites, the bar): everything in it but the moving parts, and
 *  what's around one of those. */
export function staysOf(el: HTMLElement, panes: readonly HTMLElement[]): HTMLElement[] {
  const out: HTMLElement[] = [];
  const walk = (at: HTMLElement) => {
    for (const child of at.children as Iterable<HTMLElement> & HTMLCollection) {
      if (panes.includes(child as HTMLElement) || child.classList.contains('m-swipe-ghost')) continue;
      if (panes.some((p) => child.contains(p))) walk(child as HTMLElement); else out.push(child as HTMLElement);
    }
  };
  walk(el);
  return out;
}

/** Words in a bar that stays. Match each separately: a crumb beside an address can disappear while the title stays. */
export function swapsOf(at: ShadowRoot | HTMLElement) {
  const out = new Map<string, HTMLElement>();
  for (const el of at.querySelectorAll<HTMLElement>('[data-swipe-swap]')) {
    if (el.closest('.m-swipe-ghost, .m-swapped')) continue;
    const name = el.dataset.swipeSwap || `${el.parentElement?.classList[0]} ${el.classList[0]}`;
    let key = name;
    for (let i = 2; out.has(key); i++) key = `${name} ${i}`;
    out.set(key, el);
  }
  return out;
}

export type Swap = { was: HTMLElement, copy: HTMLElement };
const SWAP_MS = 120;

/** The old words fade where they stood while the new ones take their place in the row. Only read the boxes at the turn,
 *  never as the fingers move. Keep the opacity reached if they turn straight back. */
export function createSwaps(win: Window) {
  const fading = new Map<HTMLElement, Animation>();
  // Restore only what we set. The view may already have written the next space's own variables (its drive letter, say).
  const moved = ['display', 'position', 'left', 'top', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'width', 'height', 'whiteSpace', 'pointerEvents'] as const;
  const away = new Map<HTMLElement, Record<string, string>>();
  function restore(el: HTMLElement) {
    fading.get(el)?.cancel();
    fading.delete(el);
    const css = away.get(el);
    if (css === undefined) return;
    Object.assign(el.style, css);
    el.classList.remove('m-swap-gone');
    away.delete(el);
  }
  function cross(pairs: Swap[], back = false, instant = false) {
    if (!pairs.length) return;
    const fade = !instant && !win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const leaving = pairs.map(({ was, copy }) => {
      const [go, come] = back ? [copy, was] : [was, copy];
      return { go, come, box: fade ? go.getBoundingClientRect() : null,
        opacity: fade && fading.has(go) ? Number(win.getComputedStyle(go).opacity) : 1 };
    });
    for (const { go, come, box } of leaving) {
      restore(come);
      restore(go);
      if (!back) { come.classList.add('m-swapped'); go.after(come); }
      away.set(go, Object.fromEntries(moved.map((k) => [k, go.style[k]])));
      go.classList.add('m-swap-gone');
      if (!box) { go.style.display = 'none'; continue; }
      Object.assign(go.style, { position: 'absolute', left: '0px', top: '0px', margin: '0', width: `${box.width}px`, height: `${box.height}px`, whiteSpace: 'nowrap', pointerEvents: 'none' });
    }
    if (!fade) return;
    const at = leaving.map(({ go }) => go.getBoundingClientRect());
    leaving.forEach(({ go, come, box, opacity }, i) => {
      go.style.left = `${box!.left - at[i].left}px`;
      go.style.top = `${box!.top - at[i].top}px`;
      const timing = { duration: SWAP_MS, easing: 'ease', id: 'swap' };
      try {
        fading.set(go, go.animate([{ opacity }, { opacity: 0 }], { ...timing, fill: 'forwards' }));
        fading.set(come, come.animate([{ opacity: 1 - opacity, offset: 0 }], timing));
      } catch { go.style.display = 'none'; }
    });
  }
  return {
    cross,
    remove({ was, copy }: Swap) { restore(was); restore(copy); copy.remove(); },
    clear() {
      for (const el of new Set([...fading.keys(), ...away.keys()])) {
        restore(el);
        if (el.classList.contains('m-swapped')) el.remove();
      }
    },
  };
}
