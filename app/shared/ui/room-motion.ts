// The player there and gone (and a theme's own button beside it, its sound's), smoothly, the same in every theme: its room in the
// sidebar opens and closes over MOTION_MS, what's round it giving way with it, and it fades in or out meanwhile. It's its height that
// grows (its width, in a row), not a transform: what ends over it has a frame of its own in many themes (a window, a card, a line over
// the bar), which would stand in its new place at once, or be drawn stretched. Only the sidebar's boxes are laid out for it, the rows
// in the list keep their own; once, as music begins or ends. What came and went is what the view added and took away itself. Not on
// the first drawing, never with reduced motion.
import type { View } from './render.ts';
import type { ViewModel } from './view-model.ts';
import { MOTION_EASING, MOTION_MS } from './row-motion.ts';

export function createRoomMotion(view: View, win: Window & typeof globalThis, { skip = () => false }: { skip?: () => boolean } = {}) {
  // Only the player and its companion buttons. A change of space can replace other parts of the sidebar at the same time.
  const players = () => [...(view.rootElement()?.querySelectorAll<HTMLElement>('.margin-sidebar :is(.mini-player, [data-player-control])') ?? [])];
  let leaving: { el: HTMLElement, parent: HTMLElement, next: ChildNode | null }[] = [];
  const running = new Map<Animation, () => void>();
  function stop() { for (const [a, over] of running) { a.cancel(); over(); } }
  /** Its room from nothing to its own (`way` 1), or back to nothing (-1); then `done`. */
  function play(el: HTMLElement, way: 1 | -1, done: () => void) {
    const c = win.getComputedStyle(el), box = win.getComputedStyle(el.parentElement!);
    // (Beside others in a row, not on a line of its own.)
    const row = /flex/.test(box.display) && !/column/.test(box.flexDirection) && (box.flexWrap === 'nowrap' || el.offsetWidth < el.parentElement!.clientWidth * 0.9);
    const none: Keyframe = { opacity: 0 }, own: Keyframe = { opacity: c.opacity };
    if (!/absolute|fixed/.test(c.position)) {
      const [size, least, a, b, pa, pb, gap] = row ? ['width', 'minWidth', 'marginLeft', 'marginRight', 'paddingLeft', 'paddingRight', 'columnGap'] as const : ['height', 'minHeight', 'marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'rowGap'] as const;
      for (const k of [size, least, a, b, pa, pb]) { none[k] = '0px'; own[k] = c[k] === 'auto' ? '0px' : c[k]; }
      if (/px/.test(c.flexBasis)) { none.flexBasis = '0px'; own.flexBasis = c.flexBasis; }
      // (The row's own gap beside it, there as soon as it is.)
      none[a] = `${-(parseFloat(box[gap]) || 0)}px`;
      // (Cut at the edge it comes out from, its shadow left whole at the others.)
      const cut = (px: number) => row ? `inset(-40px ${px}px -40px -40px)` : `inset(-40px -40px ${px}px -40px)`;
      none.clipPath = cut(0);
      own.clipPath = cut(-8);
    }
    const over = () => { if (running.delete(a)) done(); };
    let a: Animation;
    try { a = el.animate(way > 0 ? [none, own] : [own, none], { id: 'player', duration: MOTION_MS, easing: MOTION_EASING, fill: way > 0 ? 'none' : 'forwards' }); } catch { return done(); }
    running.set(a, over);
    a.onfinish = a.oncancel = over;
  }
  return {
    /** Keep the places in the row before the view takes the player away. */
    before(prev: ViewModel | null, next: ViewModel | null) {
      if (!prev?.ready || !next?.ready || !!prev.media === !!next.media) return false;
      stop();
      if (skip() || view.doc.hidden || win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
      leaving = prev.media ? players().map((el) => ({ el, parent: el.parentElement!, next: el.nextSibling })) : [];
      return true;
    },
    after() {
      if (!leaving.length) {
        for (const el of players()) if (el.getClientRects().length) play(el, 1, () => {});
        return;
      }
      for (const { el, parent, next } of leaving) {
        if (el.isConnected || !parent.isConnected) continue;
        // The view keeps its element for next time. Only its picture stays while it closes.
        const copy = el.cloneNode(true) as HTMLElement;
        for (const n of [copy, ...copy.querySelectorAll('*')]) for (const a of [...n.attributes]) if (a.name.startsWith('data-') || a.name === 'id') n.removeAttribute(a.name);
        copy.setAttribute('aria-hidden', 'true');
        copy.setAttribute('inert', '');
        copy.style.pointerEvents = 'none';
        parent.insertBefore(copy, next?.parentNode === parent ? next : null);
        if (copy.getClientRects().length) play(copy, -1, () => copy.remove()); else copy.remove();
      }
      leaving = [];
    },
    destroy: stop,
  };
}
