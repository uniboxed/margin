// The spaces put in order in the Library's Spaces (`m-drag="space"` on a card's head and on the handle at its foot): the
// card follows the pointer sideways and the others make room as its middle passes theirs; let go, the order it shows is
// asked for (`space.move`). Escape, or the pointer's stream broken, puts it back. The keyboard's way is the space's menu
// (Move Left, Move Right). The rows' own drag (drag.ts) leaves spaces to this one.
import type { Rt } from '../runtime.ts';

const START_PX = 5;
const EDGE_PX = 60; // this near the list's side, it scrolls
type Card = { id: string, el: HTMLElement, left: number, width: number };
type Drag = { id: string, pointerId: number, x0: number, x: number, scroll0: number, list: HTMLElement, cards: Card[], from: number, to: number, frame: number };

export function installSpaceOrder(rt: Rt) {
  const { view, container, doc, win } = rt;
  let press: { id: string, el: HTMLElement, pointerId: number, x: number } | null = null;
  let drag: Drag | null = null;
  let droppedAt = -Infinity;

  // A card is the row of the Library's list the handle is in: its list's own child.
  function cardsOf(list: HTMLElement): Card[] {
    const seen = new Map<HTMLElement, string>();
    for (const el of view.marked('m-drag', 'space')) {
      const id = view.subjectOf(el)?.id;
      let row = el as HTMLElement | null;
      while (row && row.parentElement !== list) row = row.parentElement;
      if (row && typeof id === 'string') seen.set(row, id);
    }
    return [...seen].map(([el, id]) => { const b = el.getBoundingClientRect(); return { id, el, left: b.left, width: b.width }; });
  }
  function listOf(el: HTMLElement): HTMLElement | null {
    // (The nearest box both this card and another are in.)
    const all = view.marked('m-drag', 'space');
    for (let box = el.parentElement; box; box = box.parentElement) {
      if (all.some((x) => box!.contains(x) && view.subjectOf(x)?.id !== view.subjectOf(el)?.id)) return box;
    }
    return null;
  }

  rt.listen(container, 'pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 || e.ctrlKey || !e.isPrimary || drag) return;
    press = null;
    const hit = view.owns(e.target) ? view.behaviorAt(e.target, 'm-drag') : null;
    if (hit?.value !== 'space' || (e.target as Element).closest?.('button, input, [contenteditable]')) return;
    const id = view.subjectOf(hit.el)?.id;
    if (typeof id === 'string') press = { id, el: hit.el as HTMLElement, pointerId: e.pointerId, x: e.clientX };
  });
  rt.listen(container, 'pointermove', (e: PointerEvent) => {
    if (drag?.pointerId === e.pointerId) return follow(e.clientX);
    if (press?.pointerId !== e.pointerId || Math.abs(e.clientX - press.x) < START_PX) return;
    const p = press, list = listOf(p.el);
    press = null;
    // (Cards still on their way from the last one: at their places, so they're measured there and follow the pointer.)
    rt.behaviors.librarySpaces?.still();
    if (waiting) { settle(waiting.drag); waiting = null; }
    const cards = list ? cardsOf(list) : [], from = cards.findIndex((c) => c.id === p.id);
    if (!list || from < 0 || cards.length < 2) return;
    drag = { id: p.id, pointerId: p.pointerId, x0: p.x, x: e.clientX, scroll0: list.scrollLeft, list, cards, from, to: from, frame: 0 };
    view.rootElement()?.classList.add('m-dragging', 'm-drag-space');
    cards[from].el.classList.add('m-dragging');
    try { view.rootElement()?.setPointerCapture(e.pointerId); } catch {}
    follow(e.clientX);
  });

  function follow(x: number) {
    const d = drag;
    if (!d) return;
    d.x = x;
    const moved = x - d.x0 + d.list.scrollLeft - d.scroll0, mine = d.cards[d.from];
    const middle = mine.left + mine.width / 2 + moved;
    d.to = d.cards.filter((c, i) => i !== d.from && c.left + c.width / 2 < middle).length;
    // (How far the others go: this card's width and the gap by it.)
    const step = d.cards[1].left - d.cards[0].left;
    d.cards.forEach((c, i) => {
      const by = i === d.from ? moved : i > d.from && i <= d.to ? -step : i < d.from && i >= d.to ? step : 0;
      c.el.style.transform = by ? `translateX(${by * (rt.scale?.() || 1)}px)` : '';
    });
    if (!d.frame) d.frame = win.requestAnimationFrame(nearEdge);
  }
  function nearEdge() {
    const d = drag;
    if (!d) return;
    d.frame = 0;
    const box = d.list.getBoundingClientRect(), left = d.x - box.left, right = box.right - d.x;
    const by = left < EDGE_PX ? (left - EDGE_PX) / 5 : right < EDGE_PX ? (EDGE_PX - right) / 5 : 0;
    const before = d.list.scrollLeft;
    d.list.scrollLeft += Math.max(-14, Math.min(14, by));
    if (d.list.scrollLeft !== before) follow(d.x);
  }

  function end(keep: boolean) {
    const d = drag;
    press = drag = null;
    if (!d) return;
    win.cancelAnimationFrame(d.frame);
    droppedAt = Date.now();
    const root = view.rootElement();
    root?.classList.remove('m-dragging');
    try { root?.releasePointerCapture(d.pointerId); } catch {}
    // (None moved, or not kept: each back to its place from where it's drawn.)
    if (!keep || d.to === d.from) return home(d);
    const rest = d.cards.filter((_, i) => i !== d.from);
    // (Where they are until the order drawn is the one asked for, half a second at most, the others still making room.)
    waiting = { drag: d, order: [...rest.slice(0, d.to), d.cards[d.from], ...rest.slice(d.to)].map((c) => c.id).join(), until: Date.now() + 500 };
    rt.later(tooLate, 500);
    rt.dispatch('space.move', { space: d.id, before: rest[d.to]?.id ?? null }, 'behavior');
  }
  function settle(d: Drag) {
    view.rootElement()?.classList.remove('m-drag-space');
    d.cards[d.from].el.classList.remove('m-dragging');
    for (const c of d.cards) c.el.style.transform = '';
  }
  function home(d: Drag) {
    const { librarySpaces } = rt.behaviors;
    if (librarySpaces) librarySpaces.settle(d.cards.map((c) => c.el), () => settle(d), d.cards[d.from].el); else settle(d);
  }
  let waiting: { drag: Drag, order: string, until: number } | null = null;
  /** Its new order drawn: the cards let go, the one that was dragged answered (library-spaces.ts slides them on from where they were). */
  function landed() {
    if (!waiting || rt.vm?.spaces.map((s) => s.id).join() !== waiting.order) return null;
    const { drag: d } = waiting;
    waiting = null;
    settle(d);
    return d.cards[d.from].el;
  }
  // (An order that never came: back.)
  function tooLate() {
    if (!waiting || Date.now() < waiting.until - 20) return;
    const { drag: d } = waiting;
    waiting = null;
    home(d);
  }

  rt.listen(doc, 'pointerup', (e: PointerEvent) => { if (drag?.pointerId === e.pointerId) end(true); press = null; }, true);
  rt.listen(doc, 'pointercancel', () => end(false), true);
  rt.listen(win, 'blur', () => end(false));
  // (The click after a drop: no card's.)
  rt.listen(container, 'click', (e: MouseEvent) => { if (Date.now() - droppedAt < 300) { droppedAt = -Infinity; e.preventDefault(); e.stopPropagation(); } }, true);
  rt.listen(container, 'selectstart', (e: Event) => { if (press || drag) e.preventDefault(); });
  rt.listen(container, 'dragstart', (e: Event) => { if (press || drag) e.preventDefault(); });
  rt.listen(doc, 'keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !drag) return;
    e.preventDefault();
    e.stopPropagation();
    end(false);
  }, true);

  return { landed, afterRender: landed, busy: () => !!drag, destroy: () => { end(false); if (waiting) settle(waiting.drag); waiting = null; } };
}
