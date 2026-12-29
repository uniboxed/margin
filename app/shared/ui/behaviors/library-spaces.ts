// The Library's Spaces, its cards (`m-ground="space"` in the list of `library.spaces`): the page is as wide as they need,
// so a space made or deleted there moves its edge (swipe.ts slideCards), the cards after it close up or make room with
// it, and a new one fades in. More of them than fit scroll sideways: the space shown is in sight as it opens, a space
// just made or being edited as it comes. At once with less motion.
import { bezierOf, switchEasing } from '../../../../extension/shared/space-swipe.ts';
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';

/** `extension/shared/space-swipe.ts` switchEasing's curve, as CSS writes it. */
const timing = () => { const { duration, points } = switchEasing(); return { duration, easing: bezierOf(points) }; };
const shown = (vm: ViewModel | null) => !!vm?.library.wide && vm.library.open;

export function installLibrarySpaces(rt: Rt) {
  const { view, win } = rt;
  let before: Map<HTMLElement, number> | null = null;
  let list: HTMLElement | null = null; // the cards' list, its place chosen as it's drawn, and as the Library opens again
  let open = false;
  let follows: ((k: number) => void) | null = null;
  let slides = false;
  const running = new Set<Animation>();

  // The cards are the list's own children: the one Margin's ground is on, or what holds it.
  function cards() {
    const found = new Map<HTMLElement, string>();
    const marked = (view.marked('m-ground', 'space') as HTMLElement[]).filter((el) => !el.closest('m-launcher'));
    const box = marked.map((el) => el.closest<HTMLElement>('[role="list"]')).find(Boolean) ?? null; // (a look may have its ground elsewhere too)
    if (box) for (const el of marked) if (el.dataset.spaceId && box.contains(el)) found.set(el, el.dataset.spaceId);
    return { box, found };
  }
  /** How far the list scrolls for a card to be whole in it: its middle in the list's, or none if it is already. */
  function toSight(box: HTMLElement, card: HTMLElement) {
    const b = box.getBoundingClientRect(), c = card.getBoundingClientRect();
    if (box.scrollWidth <= box.clientWidth + 1 || c.left >= b.left && c.right <= b.right) return 0;
    const by = c.left + c.width / 2 - b.left - b.width / 2;
    return Math.max(-box.scrollLeft, Math.min(box.scrollWidth - box.clientWidth - box.scrollLeft, by));
  }
  function play(el: HTMLElement, frame: Keyframe, over = false) {
    // (From there to its own place, the end held and then let go: row-motion.ts says why. The one let go over the others.)
    let a: Animation;
    try { a = el.animate([{ ...frame, offset: 0 }, ...(over ? [{ zIndex: 1, offset: 0 }, { zIndex: 1, offset: 1 }] : [])], { ...timing(), fill: 'forwards' }); } catch { return; }
    running.add(a);
    a.onfinish = () => a.cancel();
    a.oncancel = () => running.delete(a);
  }

  const still = () => { for (const a of [...running]) a.cancel(); };
  /** Each of `els` slides from where it was (`old`) to the place it has now, one that wasn't there fades in: how far each came. */
  function glide(old: Map<HTMLElement, number>, els: HTMLElement[], over?: HTMLElement) {
    still();
    const moves = els.map((el) => [el, old.has(el) ? old.get(el)! - el.getBoundingClientRect().left : null] as const);
    if (!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) for (const [el, dx] of moves) {
      if (dx === null) play(el, { opacity: 0 });
      else if (Math.abs(dx) >= 0.5) play(el, { transform: `translateX(${dx * (rt.scale?.() || 1)}px)` }, el === over);
    }
    return moves;
  }
  const lefts = (els: Iterable<HTMLElement>) => new Map([...els].map((el) => [el, el.getBoundingClientRect().left]));

  return {
    /** Every card at its place, none on its way there. */
    still,
    /** Cards let go: from where they are drawn to where `change` leaves them, `over` over the others. */
    settle(els: HTMLElement[], change: () => void, over: HTMLElement) {
      const old = lefts(els);
      change();
      glide(old, els, over);
    },
    /** Called with the model on screen and the one about to be drawn: true when its cards change (call after()). */
    before(prev: ViewModel | null, next: ViewModel | null) {
      before = null;
      if (!shown(prev) || !shown(next) || rt.behaviors.spaceOrder?.busy()) return false;
      const ids = (vm: ViewModel) => vm.library.spaces.map((s) => s.id).join();
      if (ids(prev!) === ids(next!)) return false;
      before = lefts(cards().found.keys());
      follows = null;
      slides = !!rt.behaviors.swipe?.slideCards?.(prev!.library.count, next!.library.count, (k: number) => follows?.(k));
      return true;
    },
    after() {
      const old = before;
      before = null;
      if (!old) return;
      // (One dropped in its new place: the drag's hold on the cards let go first, so they're measured where they belong.)
      const dropped = rt.behaviors.spaceOrder?.landed();
      const { box, found } = cards();
      const moves = glide(old, [...found.keys()], dropped);
      // (A new one past the list's end: the list goes to it as its edge slides. How far, by the width it comes to: by the
      // one it has on the way it went there and back.)
      const fresh = moves.find(([, dx]) => dx === null)?.[0], root = view.rootElement() as HTMLElement | null;
      if (!box || !fresh || !root) return;
      const from = box.scrollLeft, now = root.style.getPropertyValue('--m-library-cards');
      root.style.removeProperty('--m-library-cards');
      const by = toSight(box, fresh);
      if (now) root.style.setProperty('--m-library-cards', now);
      if (by && slides) follows = (k) => { box.scrollLeft = from + by * k; };
      else if (by) box.scrollLeft = from + by;
    },
    /** Called once the model is drawn, before the cards' grounds are: those in sight first (ui/background.ts cards). */
    place(vm: ViewModel) {
      const { box, found } = vm.library.spaces.length ? cards() : { box: null, found: null };
      const opens = vm.library.open && !open;
      open = vm.library.open;
      if (box === list && !opens) return;
      list = box;
      if (!box) return;
      const here = [...found].find(([, id]) => id === vm.space?.id)?.[0];
      if (here) box.scrollLeft += toSight(box, here);
    },
    destroy() { still(); before = null; follows = null; },
  };
}
